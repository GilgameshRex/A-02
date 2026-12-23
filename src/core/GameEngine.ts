import * as THREE from 'three';
import {
  calcWoolInventoryValue,
  ECONOMY_CONFIG,
  FURNITURE_CATEGORIES,
  getWoolVariantInfo,
  TIME_CONFIG,
  type FurnitureType,
  type SaveData,
  type SheepVariant,
} from '../config/economyConfig';
import { getNextHouseTierConfig } from '../config/houseTiers';
import {
  generateDailyOrders,
  MILESTONE_DEFINITIONS,
  rollNextWeather,
  WEATHER_META,
  type DailyOrderKind,
} from '../config/goalsConfig';
import { getNextPastureTierConfig, getPastureTierConfig } from '../config/pastureTiers';
import { FirstPersonController } from '../player/FirstPersonController';
import { BuildCatalogModal } from '../ui/BuildCatalogModal';
import {
  countClaimableGoals,
  getMilestoneProgress,
  GoalsModal,
} from '../ui/GoalsModal';
import {
  HudOverlay,
  type BuildCategoryTab,
  type GameMode,
  type RanchTool,
} from '../ui/HudOverlay';
import { ShopModal } from '../ui/ShopModal';
import { HouseZone } from '../world/HouseZone';
import { RaycastInteractor, type RaycastTarget } from '../world/RaycastInteractor';
import { SceneManager, type BoxCollider } from '../world/SceneManager';
import { SheepPastureSystem } from '../world/SheepPastureSystem';
import { SaveManager } from './SaveManager';

/**
 * 遊戲核心引擎：分離牧場道具（手/飼料/剪刀）與小屋建造模式（Z 進入 / X 退出、分類家具與擴建商店）。
 */
export class GameEngine {
  private readonly mountEl: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;

  private readonly saveManager = new SaveManager();
  private readonly sceneManager: SceneManager;
  private readonly sheepSystem: SheepPastureSystem;
  private readonly houseZone: HouseZone;
  private readonly player: FirstPersonController;
  private readonly interactor: RaycastInteractor;
  private readonly hud: HudOverlay;
  private readonly ranchShop: ShopModal;
  private readonly buildShop: BuildCatalogModal;
  private readonly goalsModal: GoalsModal;

  private saveData: SaveData;
  private mode: GameMode = 'title';
  private ranchTool: RanchTool = 'hand';
  private insideHouse = false;
  private buildMode = false;
  private buildRemoveMode = false;
  private buildCategory: BuildCategoryTab = 'storage';
  private buildFurniture: Exclude<FurnitureType, 'bed'> = 'crate';
  private previewRotation = 0; // 0..7（每步 45°）

  private readonly allColliders: BoxCollider[] = [];
  private currentTarget: RaycastTarget | null = null;
  private hoveredPoint: THREE.Vector3 | null = null;
  private sleeping = false;
  private sleepTimerId = 0;
  private muted = false;
  private audioCtx: AudioContext | null = null;
  private rainGainNode: GainNode | null = null;
  private rainSourceNode: AudioBufferSourceNode | null = null;

  private frameId = 0;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private saveThrottleSec = 0;
  private troughAutoTimer = 0;
  private basketAutoTimer = 0;
  private breedTimer = 0;
  private disposed = false;
  private ignoreNextUnlockAsPause = false;

  private readonly onResizeBound = () => this.handleResize();
  private readonly onPointerLockChangeBound = () => this.handlePointerLockChange();
  private readonly onKeyDownBound = (e: KeyboardEvent) => this.handleGlobalKeyDown(e);
  private readonly onWheelBound = (e: WheelEvent) => this.handleWheel(e);
  private readonly onCanvasClickBound = () => {
    if (this.mode !== 'playing' || this.sleeping) return;
    if (!this.isPointerLocked()) {
      this.player.requestPointerLock();
      return;
    }
    if (this.buildMode) {
      if (this.buildRemoveMode) {
        this.pickupTargetFurniture();
      } else {
        this.tryPlaceSelectedFurniture();
      }
    }
  };

  constructor(mountEl: HTMLElement, hudRoot: HTMLElement, modalRoot: HTMLElement) {
    this.mountEl = mountEl;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      mountEl.clientWidth || window.innerWidth,
      mountEl.clientHeight || window.innerHeight,
    );
    mountEl.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(
      68,
      (mountEl.clientWidth || window.innerWidth) /
        Math.max(1, mountEl.clientHeight || window.innerHeight),
      0.1,
      160,
    );

    this.saveData = this.saveManager.load();

    this.sceneManager = new SceneManager(
      this.renderer,
      this.isSoftwareGl,
      this.saveData.houseTier,
      this.saveData.pastureTier,
    );
    this.sheepSystem = new SheepPastureSystem(
      this.sceneManager.scene,
      this.sceneManager.pastureBounds,
      this.isSoftwareGl,
    );
    this.sheepSystem.reset(this.saveData.sheep);

    this.houseZone = new HouseZone(
      this.sceneManager.scene,
      this.saveData.houseTier,
      this.sceneManager.colliders,
      (x, z) => this.sceneManager.getGroundHeightAt(x, z),
      this.isSoftwareGl,
    );
    this.houseZone.loadPlacedItems(this.saveData.placedFurniture);
    this.houseZone.setBuildModeActive(false);
    this.syncPlayerColliders();

    this.player = new FirstPersonController(
      this.camera,
      this.renderer.domElement,
      this.allColliders,
      (x, z) => this.sceneManager.getGroundHeightAt(x, z),
      {
        onFootstep: () => this.playTone('step'),
        onJump: () => this.playTone('jump'),
      },
    );
    this.interactor = new RaycastInteractor(this.camera);

    this.hud = new HudOverlay(hudRoot, {
      onStart: () => this.startGame(),
      onResume: () => this.resumeGame(),
      onToggleMute: () => this.toggleMute(),
      onPauseClick: () => this.pauseGame(),
      onResetSave: () => this.resetProgress(),
      onSelectRanchTool: (tool) => this.selectRanchTool(tool),
      onEnterBuildMode: () => this.enterBuildMode(),
      onExitBuildMode: () => this.exitBuildMode(),
      onToggleRemoveMode: () => this.toggleBuildRemoveMode(),
      onOpenBuildShop: () => this.openBuildShop(),
      onOpenGoals: () => this.openGoalsModal(),
      onSelectBuildCategory: (cat) => this.selectBuildCategory(cat),
      onSelectBuildFurniture: (type) => this.selectBuildFurniture(type),
    });

    // 牧場售貨商店（僅羊隻/飼料/羊毛/牧場擴建）
    this.ranchShop = new ShopModal(modalRoot, {
      onSellOneWool: () => this.sellOneWool(),
      onSellAllWool: () => this.sellAllWool(),
      onBuyFeed: () => this.buyFeed(),
      onBuySheep: () => this.buySheep(),
      onUpgradePasture: () => this.upgradePasture(),
      onResetSave: () => this.resetProgress(),
      onClose: () => this.closeActiveModalAndResume(),
    });

    // 家具建材店與小屋擴建商店（位於出生點右側攤位，也可由建造模式按 B 開啟）
    this.buildShop = new BuildCatalogModal(modalRoot, {
      onBuyFurniture: (type) => this.buyFurniture(type),
      onSelectFurnitureToPlace: (type) => {
        if (!this.buildMode) {
          this.buildMode = true;
          this.houseZone.setBuildModeActive(true);
        }
        this.selectBuildFurniture(type);
        this.closeActiveModalAndResume();
      },
      onUpgradeHouse: () => this.upgradeHouse(),
      onClose: () => this.closeActiveModalAndResume(),
    });

    // 牧場目標、里程碑與每日營收成長曲線面板
    this.goalsModal = new GoalsModal(modalRoot, {
      onClaimOrder: (orderId) => this.claimDailyOrder(orderId),
      onClaimMilestone: (milestoneId) => this.claimMilestone(milestoneId),
      onClose: () => this.closeActiveModalAndResume(),
    });

    this.hud.updateStats(this.saveData);
    this.hud.updateClock(this.saveData.day, this.saveData.timeOfDay, this.saveData.weather);
    this.hud.setClaimableGoalsCount(countClaimableGoals(this.saveData));
    this.hud.setRanchTool(this.ranchTool);
    this.syncBuildHud();
    this.hud.setMode('title');
    this.hud.setMuted(this.muted);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.sceneManager.scene, this.camera);
    }

    window.addEventListener('resize', this.onResizeBound);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('wheel', this.onWheelBound, { passive: true });
    this.renderer.domElement.addEventListener('click', this.onCanvasClickBound);

    this.lastTimeMs = performance.now();
    this.tick();
  }

  private isPointerLocked(): boolean {
    return document.pointerLockElement === this.renderer.domElement;
  }

  private togglePointerLock(): void {
    if (this.isPointerLocked()) {
      this.ignoreNextUnlockAsPause = true;
      this.player.exitPointerLock();
      this.hud.showToast('滑鼠已自由（按 Alt 鎖定視角）', 1800);
    } else {
      this.player.requestPointerLock();
      this.hud.showToast('滑鼠已鎖定（按 Alt 自由移動）', 1600);
    }
  }

  private startGame(): void {
    this.ensureAudio();
    this.mode = 'playing';
    this.hud.setMode('playing');
    this.player.setActive(true);
    this.player.requestPointerLock();
    this.hud.showToast('轉身即可見兩家店鋪；按 Z 自由建造，建造內按 Q 可切換收回！', 3600);
  }

  private resumeGame(): void {
    this.ensureAudio();
    this.ranchShop.close();
    this.buildShop.close();
    this.goalsModal.close();
    this.mode = 'playing';
    this.hud.setMode('playing');
    this.player.setActive(true);
    this.player.requestPointerLock();
  }

  private pauseGame(): void {
    if (this.mode === 'title' || this.mode === 'paused' || this.sleeping) return;
    this.ranchShop.close();
    this.buildShop.close();
    this.goalsModal.close();
    this.mode = 'paused';
    this.player.setActive(false);
    this.clearTargetState();
    this.hud.setMode('paused');
    if (this.isPointerLocked()) {
      this.ignoreNextUnlockAsPause = true;
      this.player.exitPointerLock();
    }
  }

  private openRanchShop(): void {
    this.ensureAudio();
    this.mode = 'shop';
    this.player.setActive(false);
    this.clearTargetState();
    this.hud.setMode('shop');
    this.ranchShop.open(this.saveData);
    if (this.isPointerLocked()) {
      this.ignoreNextUnlockAsPause = true;
      this.player.exitPointerLock();
    }
  }

  private openBuildShop(): void {
    this.ensureAudio();
    this.mode = 'buildShop';
    this.player.setActive(false);
    this.clearTargetState();
    this.hud.setMode('buildShop');
    this.buildShop.open(this.saveData, this.buildCategory);
    if (this.isPointerLocked()) {
      this.ignoreNextUnlockAsPause = true;
      this.player.exitPointerLock();
    }
  }

  private openGoalsModal(): void {
    if (this.mode === 'title' || this.sleeping) return;
    this.ensureAudio();
    this.ranchShop.close();
    this.buildShop.close();
    this.mode = 'goals';
    this.player.setActive(false);
    this.clearTargetState();
    this.hud.setMode('goals');
    this.goalsModal.open(this.saveData);
    if (this.isPointerLocked()) {
      this.ignoreNextUnlockAsPause = true;
      this.player.exitPointerLock();
    }
  }

  private closeActiveModalAndResume(): void {
    if (!this.ranchShop.isOpen() && !this.buildShop.isOpen() && !this.goalsModal.isOpen()) return;
    this.ranchShop.close();
    this.buildShop.close();
    this.goalsModal.close();
    this.mode = 'playing';
    this.hud.setMode('playing');
    this.player.setActive(true);
    this.player.requestPointerLock();
  }

  private selectRanchTool(tool: RanchTool): void {
    this.ranchTool = tool;
    this.hud.setRanchTool(tool);
    this.playTone('rotate');
  }

  private enterBuildMode(): void {
    if (this.buildMode) return;
    this.buildMode = true;
    this.buildRemoveMode = false;
    this.houseZone.setBuildModeActive(true);
    this.syncBuildHud();
    this.playTone('open');
    this.hud.showToast('已進入自由建造：R/滾輪旋轉 45° · Q 收回模式 · B 商店 · X 退出', 3200);
  }

  private exitBuildMode(reason?: string): void {
    if (!this.buildMode) return;
    this.buildMode = false;
    this.buildRemoveMode = false;
    this.buildShop.close();
    this.houseZone.setBuildModeActive(false);
    this.clearTargetState();
    this.syncBuildHud();
    this.playTone('open');
    this.hud.showToast(reason ?? '已退出建造模式', 1600);
  }

  private toggleBuildRemoveMode(): void {
    if (!this.buildMode) return;
    this.buildRemoveMode = !this.buildRemoveMode;
    this.houseZone.updatePreview(null, null, 0);
    this.syncBuildHud();
    this.playTone('rotate');
    this.hud.showToast(
      this.buildRemoveMode
        ? '已切換收回模式：對準家具按 E 或左鍵收回'
        : '已返回擺放模式',
      1800,
    );
  }

  private selectBuildCategory(cat: BuildCategoryTab): void {
    this.buildCategory = cat;
    this.buildRemoveMode = false;
    const firstInCat = (Object.values(ECONOMY_CONFIG.furniture) as (typeof ECONOMY_CONFIG.furniture)[FurnitureType][])
      .find((item) => item.buyable && item.category === cat);
    if (firstInCat) {
      this.buildFurniture = firstInCat.id as Exclude<FurnitureType, 'bed'>;
    }
    this.syncBuildHud();
    this.playTone('rotate');
  }

  private selectBuildFurniture(type: Exclude<FurnitureType, 'bed'>): void {
    const info = ECONOMY_CONFIG.furniture[type];
    if (info.category !== 'sleep') {
      this.buildCategory = info.category;
    }
    this.buildRemoveMode = false;
    this.buildFurniture = type;
    this.syncBuildHud();
    this.playTone('rotate');
  }

  private syncBuildHud(): void {
    this.hud.setBuildState(
      this.insideHouse,
      this.buildMode,
      this.buildRemoveMode,
      this.buildCategory,
      this.buildFurniture,
      this.houseZone.getCurrentTier(),
      this.houseZone.getPlacedCount(),
    );
  }

  private syncPlayerColliders(): void {
    this.allColliders.length = 0;
    this.allColliders.push(...this.sceneManager.colliders);
    this.allColliders.push(...this.houseZone.getPlacedColliders());
  }

  private rotateActiveAction(): void {
    if (this.mode !== 'playing' || this.sleeping) return;
    this.ensureAudio();

    if (this.buildMode) {
      this.previewRotation = (this.previewRotation + 1) % 8;
      this.playTone('rotate');
      this.hud.showToast(`預覽角度：${this.previewRotation * 45}°`, 900);
      return;
    }

    if (this.currentTarget?.type === 'furniture' && this.currentTarget.furnitureId) {
      const res = this.houseZone.rotatePlacedFurniture(this.currentTarget.furnitureId);
      if (res.ok && res.item) {
        const stored = this.saveData.placedFurniture.find((p) => p.id === res.item!.id);
        if (stored) stored.rotSteps = res.item.rotSteps;
        this.syncPlayerColliders();
        this.persistAndSyncUi();
        this.playTone('rotate');
        this.hud.showToast(`已旋轉至 ${res.item.rotSteps * 45}°`, 900);
      } else if (res.reason) {
        this.hud.showToast(res.reason, 1400);
      }
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (this.mode !== 'playing' || !this.isPointerLocked() || this.sleeping) return;
    if (Math.abs(e.deltaY) < 4) return;
    if (this.buildMode || this.currentTarget?.type === 'furniture') {
      this.rotateActiveAction();
    }
  }

  private pickupTargetFurniture(): void {
    if (!this.buildMode) return;
    // 用獨立射線偵測準星對準的已放置家具
    const target = this.interactor.detect(
      [],
      [],
      [],
      [],
      this.houseZone.furnitureInteractables,
      [],
      false,
    );
    if (!target || target.type !== 'furniture' || !target.furnitureId) {
      this.hud.showToast('請將準星對準欲收回的家具再按 Q', 1600);
      return;
    }

    const removed = this.houseZone.removePlacedFurniture(target.furnitureId);
    if (!removed) {
      this.hud.showToast('主臥木床無法收回（保留供睡覺使用）', 1800);
      return;
    }
    if (removed.type === 'bed') return;

    this.saveData.placedFurniture = this.saveData.placedFurniture.filter(
      (item) => item.id !== removed.id,
    );
    this.saveData.furnitureInventory[removed.type] += 1;
    this.syncPlayerColliders();
    this.persistAndSyncUi();
    this.playTone('open');
    this.hud.showToast(`已收回「${ECONOMY_CONFIG.furniture[removed.type].name}」`, 1600);
  }

  private sleepToNextDay(): void {
    if (this.sleeping) return;
    this.ensureAudio();
    this.sleeping = true;
    this.player.setActive(false);
    this.clearTargetState();
    this.playTone('sleep');

    const nextDay = this.saveData.day + 1;
    const pastureCap = getPastureTierConfig(this.saveData.pastureTier).maxSheep;
    const { newlyReady, grownUpCount, bornVariant } = this.sheepSystem.advanceOvernight(
      TIME_CONFIG.overnightWoolBonusFed,
      TIME_CONFIG.overnightWoolBonusHungry,
      TIME_CONFIG.overnightHungerDrain,
      pastureCap,
    );
    if (bornVariant) {
      this.saveData.sheep += 1;
      this.saveData.totalLambsBorn += 1;
    }

    const parts: string[] = [];
    if (newlyReady > 0) parts.push(`${newlyReady} 隻綿羊毛量已滿可剪`);
    if (grownUpCount > 0) parts.push(`${grownUpCount} 隻小羊長大成羊`);
    if (bornVariant) {
      const info = getWoolVariantInfo(bornVariant);
      parts.push(`誕生 1 隻${info.name}小羊`);
    }
    const summary =
      parts.length > 0 ? `醒來後：${parts.join('，')}！` : '新的一天開始，記得餵食羊群。';

    this.hud.setSleepTransition(true, nextDay, summary);

    this.sleepTimerId = window.setTimeout(() => {
      if (this.disposed) return;
      this.rolloverToNextDay(nextDay);
      this.saveData.timeOfDay = TIME_CONFIG.morningWakeTime;
      this.persistAndSyncUi();
      this.hud.updateClock(this.saveData.day, this.saveData.timeOfDay, this.saveData.weather);
      this.playTone('upgrade');

      this.sleepTimerId = window.setTimeout(() => {
        if (this.disposed) return;
        this.hud.setSleepTransition(false);
        this.sleeping = false;
        if (this.mode === 'playing') {
          this.player.setActive(true);
          const wLabel = WEATHER_META[this.saveData.weather].label;
          this.hud.showToast(`早安！第 ${nextDay} 天 · 今日天氣：${wLabel}`, 2600);
        }
      }, 450);
    }, 650);
  }

  private handlePointerLockChange(): void {
    const locked = this.isPointerLocked();
    this.player.setPointerLocked(locked);

    if (!locked && this.mode === 'playing' && !this.sleeping) {
      if (this.ignoreNextUnlockAsPause) {
        this.ignoreNextUnlockAsPause = false;
        return;
      }
      this.mode = 'paused';
      this.player.setActive(false);
      this.clearTargetState();
      this.hud.setMode('paused');
    } else if (locked) {
      this.ignoreNextUnlockAsPause = false;
    }
  }

  private handleGlobalKeyDown(e: KeyboardEvent): void {
    if (e.repeat || this.sleeping) return;

    if (this.mode === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.startGame();
      }
      return;
    }

    if (e.code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.mode === 'shop' || this.mode === 'buildShop' || this.mode === 'goals') {
      if (
        e.code === 'Escape' ||
        (this.mode === 'shop' && e.code === 'KeyE') ||
        (this.mode === 'buildShop' && e.code === 'KeyB') ||
        (this.mode === 'goals' && e.code === 'KeyG')
      ) {
        e.preventDefault();
        this.closeActiveModalAndResume();
      }
      return;
    }

    if (this.mode === 'paused') {
      if (e.code === 'Escape' || e.code === 'Enter') {
        e.preventDefault();
        this.resumeGame();
      }
      return;
    }

    // Playing mode
    if (e.code === 'Escape') {
      this.pauseGame();
      return;
    }

    // G 開啟牧場目標、里程碑與每日營收曲線面板
    if (e.code === 'KeyG') {
      e.preventDefault();
      this.openGoalsModal();
      return;
    }

    // Alt 切換滑鼠鎖定 / 自由游標（不暫停遊戲，方便點擊 UI 按鈕）
    if (e.code === 'AltLeft' || e.code === 'AltRight') {
      e.preventDefault();
      this.togglePointerLock();
      return;
    }

    // 進入 / 退出建造模式（Z 進入，X 退出；屋內與戶外皆可自由建造）
    if (e.code === 'KeyZ' && !this.buildMode) {
      e.preventDefault();
      this.enterBuildMode();
      return;
    }
    if (e.code === 'KeyX' && this.buildMode) {
      e.preventDefault();
      this.exitBuildMode();
      return;
    }

    // 建造模式專屬操作
    if (this.buildMode) {
      if (e.code === 'KeyB') {
        e.preventDefault();
        this.openBuildShop();
        return;
      }
      if (e.code === 'Tab') {
        e.preventDefault();
        const curIdx = FURNITURE_CATEGORIES.findIndex((c) => c.id === this.buildCategory);
        const nextCat = FURNITURE_CATEGORIES[(curIdx + 1) % FURNITURE_CATEGORIES.length];
        this.selectBuildCategory(nextCat.id);
        return;
      }
      if (e.code === 'KeyR') {
        this.rotateActiveAction();
        return;
      }
      if (e.code === 'KeyQ') {
        if (this.buildRemoveMode) {
          this.toggleBuildRemoveMode();
        } else {
          // 若準星正對準家具就直接收回，否則切換至收回模式
          const aim = this.interactor.detect(
            [],
            [],
            [],
            [],
            this.houseZone.furnitureInteractables,
            [],
            false,
          );
          if (aim?.type === 'furniture' && aim.furnitureId) {
            this.pickupTargetFurniture();
          } else {
            this.toggleBuildRemoveMode();
          }
        }
        return;
      }
      if (e.code === 'KeyE') {
        e.preventDefault();
        if (this.buildRemoveMode) {
          this.pickupTargetFurniture();
        } else {
          this.tryPlaceSelectedFurniture();
        }
        return;
      }
      return;
    }

    // 一般牧場模式道具列：1 手 / 2 飼料 / 3 剪刀
    if (e.code === 'Digit1') {
      this.selectRanchTool('hand');
      return;
    }
    if (e.code === 'Digit2') {
      this.selectRanchTool('feed');
      return;
    }
    if (e.code === 'Digit3') {
      this.selectRanchTool('shears');
      return;
    }
    if (e.code === 'KeyR') {
      this.rotateActiveAction();
      return;
    }
    if (e.code === 'KeyE') {
      e.preventDefault();
      this.performInteract();
    }
  }

  private performInteract(): void {
    if (!this.currentTarget) return;
    this.ensureAudio();

    if (this.currentTarget.type === 'wool' && this.currentTarget.woolId) {
      if (this.ranchTool !== 'hand') {
        this.hud.showToast('請按 1 切換至「互動之手」撿取羊毛', 1600);
        return;
      }
      const variant = this.sheepSystem.collectWoolBall(this.currentTarget.woolId);
      if (variant) {
        this.saveData.woolInventory[variant] += 1;
        this.syncTotalWoolCount();
        this.persistAndSyncUi();
        this.playTone('pickup');
        const info = getWoolVariantInfo(variant);
        this.hud.showToast(`撿起 1 顆${info.woolName}！（價值 ${info.sellPrice} 金幣）`, 1800);
        this.clearTargetState();
      }
      return;
    }

    if (this.currentTarget.type === 'shop') {
      this.playTone('open');
      this.openRanchShop();
      return;
    }

    if (this.currentTarget.type === 'build-shop') {
      this.playTone('open');
      this.openBuildShop();
      return;
    }

    if (this.currentTarget.type === 'furniture') {
      if (this.currentTarget.furnitureType === 'bed') {
        this.sleepToNextDay();
      } else if (this.currentTarget.furnitureType === 'trough' && this.currentTarget.furnitureId) {
        const id = this.currentTarget.furnitureId;
        const currentCharges = this.houseZone.getTroughCharge(id);
        if (currentCharges >= ECONOMY_CONFIG.troughMaxCharges) {
          this.hud.showToast(`飼料槽已滿（${currentCharges}/${ECONOMY_CONFIG.troughMaxCharges}）`, 1500);
          return;
        }
        if (this.saveData.feed <= 0) {
          this.hud.showToast('飼料不足！請至左側牧場商店購買', 1800);
          return;
        }
        const added = this.houseZone.refillTrough(id, this.saveData.feed);
        if (added > 0) {
          this.saveData.feed -= added;
          this.persistAndSyncUi();
          this.playTone('buy');
          const after = this.houseZone.getTroughCharge(id);
          this.hud.showToast(`已補入 ${added} 份飼料（${after}/${ECONOMY_CONFIG.troughMaxCharges}），將自動餵食羊群`, 2200);
        }
      } else if (this.currentTarget.furnitureType === 'woolbasket' && this.currentTarget.furnitureId) {
        const collected = this.houseZone.takeAllBasketWool(this.currentTarget.furnitureId);
        const total = collected.white + collected.golden + collected.pink;
        if (total <= 0) {
          this.hud.showToast('羊毛集中籃目前是空的（會自動收集 9.5m 內羊毛）', 1700);
          return;
        }
        this.saveData.woolInventory.white += collected.white;
        this.saveData.woolInventory.golden += collected.golden;
        this.saveData.woolInventory.pink += collected.pink;
        this.syncTotalWoolCount();
        this.persistAndSyncUi();
        this.playTone('pickup');
        this.hud.showToast(`一次收取籃內 ${total} 顆羊毛！（總計 ${this.saveData.wool} 顆）`, 2000);
      } else {
        this.rotateActiveAction();
      }
      return;
    }

    if (this.currentTarget.type === 'sheep' && this.currentTarget.sheepId) {
      const id = this.currentTarget.sheepId;
      const status = this.sheepSystem.getSheepStatus(id);
      if (!status) return;

      if (this.ranchTool === 'shears') {
        if (status.isLamb) {
          this.hud.showToast(`${status.variantName}小羊成長中（${status.growthProgress}%），長大後才能剪毛`, 1600);
          return;
        }
        if (!status.readyToShear) {
          this.hud.showToast(`羊毛尚未長滿（目前 ${status.woolProgress}%）`, 1500);
          return;
        }
        const shearedVariant = this.sheepSystem.shearSheep(id);
        if (shearedVariant) {
          const info = getWoolVariantInfo(shearedVariant);
          this.saveData.totalSheared += 1;
          this.advanceOrderProgress('shear', 1);
          this.persistAndSyncUi();
          this.playTone('shear');
          this.hud.showToast(`剪下${info.woolName}！按 1 用手撿起（或交由集中籃自動收集）`, 2100);
        }
        return;
      }

      if (this.ranchTool === 'feed') {
        if (status.hunger >= ECONOMY_CONFIG.feedPromptThreshold) {
          this.hud.showToast(`這隻${status.variantName}很飽了（飽食度 ${status.hunger}%）`, 1400);
          return;
        }
        if (this.saveData.feed <= 0) {
          this.hud.showToast('飼料不足！請至牧場售貨商店購買', 1800);
          return;
        }
        const res = this.sheepSystem.feedSheep(id);
        if (res.ok) {
          this.saveData.feed -= 1;
          this.saveData.totalFed += 1;
          this.advanceOrderProgress('feed', 1);
          this.persistAndSyncUi();
          this.playTone('baa');
          this.hud.showToast(`餵食成功！飽食度 ${res.hungerAfter}%`, 1600);
        }
        return;
      }

      // 手持互動之手時提示玩家切換工具
      if (status.isLamb) {
        this.hud.showToast(`${status.variantName}小羊成長中（飽食 ${status.hunger}% · 成長 ${status.growthProgress}%）`, 1700);
      } else if (status.readyToShear) {
        this.hud.showToast(`${status.variantName}毛已滿！按 3 切換剪刀剪取${status.woolName}`, 1800);
      } else if (status.hunger < ECONOMY_CONFIG.feedPromptThreshold) {
        this.hud.showToast(`${status.variantName}餓了！請按 2 切換飼料餵食`, 1700);
      } else {
        this.hud.showToast(`${status.variantName}健康成長中（飽食 ${status.hunger}% · 毛量 ${status.woolProgress}%）`, 1600);
      }
    }
  }

  private tryPlaceSelectedFurniture(): void {
    const type = this.buildFurniture;
    const info = ECONOMY_CONFIG.furniture[type];
    if (this.saveData.furnitureInventory[type] <= 0) {
      this.hud.showToast(`沒有「${info.name}」庫存，按 B 開啟家具建材店購買`, 1900);
      return;
    }
    if (!this.hoveredPoint) {
      this.hud.showToast('請瞄準地面或屋內地板擺放家具', 1600);
      return;
    }
    const result = this.houseZone.tryPlaceFurniture(
      type,
      this.hoveredPoint.x,
      this.hoveredPoint.z,
      this.previewRotation,
      this.player.position,
    );
    if (!result.ok || !result.item) {
      this.hud.showToast(result.reason ?? '碰撞箱重疊，無法擺放於此處', 1800);
      return;
    }

    this.saveData.furnitureInventory[type] -= 1;
    this.saveData.placedFurniture.push(result.item);
    this.syncPlayerColliders();
    this.persistAndSyncUi();
    this.playTone('place');
    this.hud.showToast(`已放置「${info.name}」(${result.item.rotSteps * 45}°)`, 1500);
  }

  private syncTotalWoolCount(): void {
    const inv = this.saveData.woolInventory;
    this.saveData.wool = inv.white + inv.golden + inv.pink;
  }

  private recordRevenue(amount: number): void {
    if (amount <= 0) return;
    this.saveData.coins += amount;
    this.saveData.todayRevenue += amount;
    this.saveData.totalCoinsEarned += amount;
    this.advanceOrderProgress('earnCoins', amount);
  }

  private advanceOrderProgress(kind: DailyOrderKind, delta: number): void {
    if (delta <= 0) return;
    for (const order of this.saveData.dailyOrders) {
      if (order.claimed || order.kind !== kind || order.progress >= order.target) continue;
      order.progress = Math.min(order.target, order.progress + delta);
      if (order.progress >= order.target) {
        this.hud.showToast(`每日訂單完成：「${order.title}」按 G 領取獎勵！`, 2600);
      }
    }
  }

  private rolloverToNextDay(nextDay: number): void {
    const prevDay = this.saveData.day;
    const earned = this.saveData.todayRevenue;
    const existingIdx = this.saveData.dailyRevenueLog.findIndex((e) => e.day === prevDay);
    if (existingIdx >= 0) {
      this.saveData.dailyRevenueLog[existingIdx] = { day: prevDay, earned };
    } else {
      this.saveData.dailyRevenueLog.push({ day: prevDay, earned });
    }
    if (this.saveData.dailyRevenueLog.length > 10) {
      this.saveData.dailyRevenueLog = this.saveData.dailyRevenueLog.slice(-10);
    }
    this.saveData.day = nextDay;
    this.saveData.todayRevenue = 0;
    this.saveData.dailyOrders = generateDailyOrders(nextDay);
    this.saveData.weather = rollNextWeather(nextDay);
  }

  private claimDailyOrder(orderId: string): void {
    const order = this.saveData.dailyOrders.find((item) => item.id === orderId);
    if (!order || order.claimed || order.progress < order.target) return;
    order.claimed = true;
    this.recordRevenue(order.rewardCoins);
    if (order.rewardFeed > 0) this.saveData.feed += order.rewardFeed;
    this.persistAndSyncUi();
    this.playTone('upgrade');
    const feedText = order.rewardFeed > 0 ? ` 與 ${order.rewardFeed} 份飼料` : '';
    this.hud.showToast(`領取訂單獎勵：+${order.rewardCoins} 金幣${feedText}`, 2200);
  }

  private claimMilestone(milestoneId: string): void {
    if (this.saveData.claimedMilestones.includes(milestoneId)) return;
    const def = MILESTONE_DEFINITIONS.find((m) => m.id === milestoneId);
    if (!def) return;
    if (!getMilestoneProgress(milestoneId, this.saveData).done) return;
    this.saveData.claimedMilestones.push(milestoneId);
    this.recordRevenue(def.rewardCoins);
    this.persistAndSyncUi();
    this.playTone('upgrade');
    this.hud.showToast(`達成里程碑「${def.title}」！獲得 +${def.rewardCoins} 金幣`, 2500);
  }

  private sellOneWool(): void {
    const inv = this.saveData.woolInventory;
    const order: SheepVariant[] = ['white', 'golden', 'pink'];
    const variant = order.find((v) => inv[v] > 0);
    if (!variant) return;

    const info = getWoolVariantInfo(variant);
    inv[variant] -= 1;
    this.syncTotalWoolCount();
    this.saveData.totalWoolSold += 1;
    this.recordRevenue(info.sellPrice);
    this.persistAndSyncUi();
    this.playTone('coin');
    this.hud.showToast(`售出 1 顆${info.woolName}，獲得 +${info.sellPrice} 金幣`, 1900);
  }

  private sellAllWool(): void {
    const inv = this.saveData.woolInventory;
    const qty = inv.white + inv.golden + inv.pink;
    if (qty <= 0) return;

    const earned = calcWoolInventoryValue(inv);
    inv.white = 0;
    inv.golden = 0;
    inv.pink = 0;
    this.saveData.wool = 0;
    this.saveData.totalWoolSold += qty;
    this.recordRevenue(earned);
    this.persistAndSyncUi();
    this.playTone('coin');
    this.hud.showToast(`全數售出 ${qty} 顆羊毛，獲得 +${earned} 金幣`, 2200);
  }

  private buyFeed(): void {
    const cfg = ECONOMY_CONFIG;
    if (this.saveData.coins < cfg.feedBundleCost) return;
    this.saveData.coins -= cfg.feedBundleCost;
    this.saveData.feed += cfg.feedBundleAmount;
    this.persistAndSyncUi();
    this.playTone('buy');
    this.hud.showToast(`購買了 ${cfg.feedBundleAmount} 份飼料！`, 1800);
  }

  private buySheep(): void {
    const cfg = ECONOMY_CONFIG;
    const cap = getPastureTierConfig(this.saveData.pastureTier).maxSheep;
    if (this.saveData.sheep >= cap) return;
    if (this.saveData.coins < cfg.sheepBuyCost) return;

    this.saveData.coins -= cfg.sheepBuyCost;
    this.saveData.sheep += 1;
    const addedVariant = this.sheepSystem.setSheepCount(this.saveData.sheep);
    this.persistAndSyncUi();
    this.playTone(addedVariant && addedVariant !== 'white' ? 'upgrade' : 'buy');
    this.playTone('baa');
    if (addedVariant && addedVariant !== 'white') {
      const info = getWoolVariantInfo(addedVariant);
      this.hud.showToast(`恭喜迎來稀有「${info.name}」（產出${info.woolName} ${info.sellPrice} 金幣）！`, 3000);
    } else {
      this.hud.showToast(`羊圈迎來了第 ${this.saveData.sheep} 隻綿羊！`, 2200);
    }
  }

  private upgradePasture(): void {
    const next = getNextPastureTierConfig(this.saveData.pastureTier);
    if (!next || this.saveData.coins < next.upgradeCost) return;

    this.saveData.coins -= next.upgradeCost;
    this.saveData.pastureTier = next.tier;
    this.sceneManager.rebuildPasture(next.tier);
    this.sheepSystem.syncBoundsAfterUpgrade();
    this.syncPlayerColliders();
    this.persistAndSyncUi();
    this.playTone('upgrade');
    this.hud.showToast(
      `牧場擴建為 ${next.label}（上限 ${next.maxSheep} 隻綿羊）！`,
      2800,
    );
  }

  private buyFurniture(type: Exclude<FurnitureType, 'bed'>): void {
    const item = ECONOMY_CONFIG.furniture[type];
    if (this.saveData.coins < item.cost) return;
    this.saveData.coins -= item.cost;
    this.saveData.furnitureInventory[type] += 1;
    this.persistAndSyncUi();
    this.playTone('buy');
    this.hud.showToast(`購入「${item.name}」×1`, 1600);
  }

  private upgradeHouse(): void {
    const next = getNextHouseTierConfig(this.saveData.houseTier);
    if (!next || this.saveData.coins < next.upgradeCost) return;

    this.saveData.coins -= next.upgradeCost;
    this.saveData.houseTier = next.tier;
    this.sceneManager.rebuildFarmhouse(next.tier);
    this.houseZone.setTier(next.tier);
    this.syncPlayerColliders();
    this.persistAndSyncUi();
    this.playTone('upgrade');
    this.hud.showToast(
      `小屋擴建為 ${next.label}（${next.houseWidth}×${next.houseDepth}m）！`,
      2800,
    );
  }

  private resetProgress(): void {
    this.saveData = this.saveManager.reset();
    this.sceneManager.rebuildFarmhouse(this.saveData.houseTier);
    this.sceneManager.rebuildPasture(this.saveData.pastureTier);
    this.sheepSystem.syncBoundsAfterUpgrade();
    this.sheepSystem.reset(this.saveData.sheep);
    this.houseZone.setTier(this.saveData.houseTier);
    this.houseZone.loadPlacedItems(this.saveData.placedFurniture);
    this.syncPlayerColliders();
    this.player.resetSpawn();
    this.ranchTool = 'hand';
    this.buildMode = false;
    this.buildRemoveMode = false;
    this.troughAutoTimer = 0;
    this.basketAutoTimer = 0;
    this.breedTimer = 0;
    this.houseZone.setBuildModeActive(false);
    this.previewRotation = 0;
    this.hud.setRanchTool(this.ranchTool);
    this.hud.updateStats(this.saveData);
    this.hud.updateClock(this.saveData.day, this.saveData.timeOfDay, this.saveData.weather);
    this.hud.setClaimableGoalsCount(countClaimableGoals(this.saveData));
    this.syncBuildHud();
    if (this.ranchShop.isOpen()) this.ranchShop.update(this.saveData);
    if (this.buildShop.isOpen()) this.buildShop.update(this.saveData);
    if (this.goalsModal.isOpen()) this.goalsModal.update(this.saveData);
    this.playTone('open');
    this.hud.showToast('已重置所有存檔資料', 2200);
  }

  private persistAndSyncUi(): void {
    this.saveManager.save(this.saveData);
    this.hud.updateStats(this.saveData);
    this.hud.setClaimableGoalsCount(countClaimableGoals(this.saveData));
    this.syncBuildHud();
    if (this.ranchShop.isOpen()) this.ranchShop.update(this.saveData);
    if (this.buildShop.isOpen()) this.buildShop.update(this.saveData);
    if (this.goalsModal.isOpen()) this.goalsModal.update(this.saveData);
  }

  private clearTargetState(): void {
    this.currentTarget = null;
    this.hoveredPoint = null;
    this.houseZone.updatePreview(null, null, 0);
    this.hud.setPrompt(null);
  }

  private toggleMute(): void {
    this.muted = !this.muted;
    this.hud.setMuted(this.muted);
    this.hud.showToast(this.muted ? '已靜音' : '已開啟音效', 1200);
  }

  private tick(): void {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedSec += dt;

    if (this.mode === 'title') {
      const angle = Math.sin(this.elapsedSec * 0.16) * 0.44;
      const radius = 20.5;
      this.camera.position.set(
        Math.sin(angle) * radius,
        7.8 + Math.sin(this.elapsedSec * 0.35) * 0.3,
        Math.cos(angle) * radius,
      );
      this.camera.lookAt(-0.4, 1.5, -1.8);
    } else if (this.mode === 'playing' && !this.sleeping) {
      // 推進晝夜時間
      this.saveData.timeOfDay += dt / TIME_CONFIG.fullDayDurationSec;
      if (this.saveData.timeOfDay >= 1) {
        this.saveData.timeOfDay -= 1;
        this.rolloverToNextDay(this.saveData.day + 1);
        this.persistAndSyncUi();
        const wLabel = WEATHER_META[this.saveData.weather].label;
        this.hud.showToast(`迎接第 ${this.saveData.day} 天 · 今日天氣：${wLabel}`, 2400);
      }
      this.saveThrottleSec += dt;
      if (this.saveThrottleSec >= 10) {
        this.saveThrottleSec = 0;
        this.saveManager.save(this.saveData);
      }
      this.hud.updateClock(this.saveData.day, this.saveData.timeOfDay, this.saveData.weather);

      // 牧場自然繁殖檢查（需 2 隻健康成羊且未達牧場上限）
      this.breedTimer += dt;
      if (this.breedTimer >= ECONOMY_CONFIG.breedCheckIntervalSec) {
        this.breedTimer = 0;
        const pastureCap = getPastureTierConfig(this.saveData.pastureTier).maxSheep;
        const born = this.sheepSystem.tryNaturalBreed(pastureCap);
        if (born) {
          this.saveData.sheep += 1;
          this.saveData.totalLambsBorn += 1;
          this.persistAndSyncUi();
          this.playTone('upgrade');
          this.playTone('baa');
          const info = getWoolVariantInfo(born);
          this.hud.showToast(`牧場喜訊！誕生了可愛的${info.name}小羊`, 3000);
        }
      }

      // 牧場自動化 1：機能飼料槽定期自動餵食附近飢餓羊群
      this.troughAutoTimer += dt;
      if (this.troughAutoTimer >= ECONOMY_CONFIG.troughAutoFeedIntervalSec) {
        this.troughAutoTimer = 0;
        const troughs = this.houseZone.getPlacedTroughs();
        for (const trough of troughs) {
          if (trough.charges <= 0) continue;
          const fed = this.sheepSystem.feedOneHungrySheepNear(
            trough.x,
            trough.z,
            ECONOMY_CONFIG.troughAutoFeedRadius,
            ECONOMY_CONFIG.troughAutoFeedThreshold,
            ECONOMY_CONFIG.feedRestoreAmount,
          );
          if (fed) {
            this.houseZone.consumeTroughCharge(trough.id);
          }
        }
      }

      // 牧場自動化 2：羊毛集中籃定期自動吸入範圍內掉落羊毛球
      this.basketAutoTimer += dt;
      if (this.basketAutoTimer >= ECONOMY_CONFIG.woolBasketCollectIntervalSec) {
        this.basketAutoTimer = 0;
        const baskets = this.houseZone.getPlacedBaskets();
        let totalAutoCollected = 0;
        for (const basket of baskets) {
          const collected = this.sheepSystem.collectWoolBallsNear(
            basket.x,
            basket.z,
            ECONOMY_CONFIG.woolBasketCollectRadius,
          );
          for (const variant of collected) {
            this.houseZone.addWoolToBasket(basket.id, variant);
          }
          totalAutoCollected += collected.length;
        }
        if (totalAutoCollected > 0) {
          this.playTone('pickup');
          this.hud.showToast(`羊毛集中籃已自動收取 ${totalAutoCollected} 顆羊毛`, 1700);
        }
      }

      this.player.update(dt);

      const nowInside = this.houseZone.isInsideHouse(
        this.player.position.x,
        this.player.position.z,
      );
      if (nowInside !== this.insideHouse) {
        this.insideHouse = nowInside;
        this.syncBuildHud();
      }

      this.currentTarget = this.interactor.detect(
        this.sheepSystem.woolInteractables,
        this.sheepSystem.sheepInteractables,
        this.sceneManager.ranchShopInteractables,
        this.sceneManager.buildShopInteractables,
        this.houseZone.furnitureInteractables,
        this.sceneManager.placementSurfaces,
        this.buildMode,
      );

      if (this.buildMode) {
        if (this.buildRemoveMode) {
          this.hoveredPoint = null;
          this.houseZone.updatePreview(null, null, 0);
          const removeTarget = this.interactor.detect(
            [],
            [],
            [],
            [],
            this.houseZone.furnitureInteractables,
            [],
            false,
          );
          if (removeTarget?.type === 'furniture' && removeTarget.furnitureType) {
            const name = ECONOMY_CONFIG.furniture[removeTarget.furnitureType].name;
            if (removeTarget.furnitureType === 'bed') {
              this.hud.setPrompt({
                key: '·',
                label: '主臥木床無法收回（保留睡覺）',
                subHint: 'Q 返回擺放 · X 退出建造',
                valid: false,
              });
            } else {
              this.hud.setPrompt({
                key: 'E',
                label: `收回「${name}」至背包`,
                subHint: '左鍵 / E 收回 · Q 返回擺放 · X 退出',
                valid: true,
              });
            }
          } else {
            this.hud.setPrompt({
              key: 'Q',
              label: '收回模式：對準家具收回',
              subHint: '左鍵 / E 收回 · Q 返回擺放 · X 退出',
              valid: true,
            });
          }
        } else if (this.currentTarget?.type === 'placement-surface' && this.currentTarget.hitPoint) {
          this.hoveredPoint = this.currentTarget.hitPoint;
          const check = this.houseZone.updatePreview(
            this.hoveredPoint,
            this.buildFurniture,
            this.previewRotation,
            this.player.position,
          );
          const info = ECONOMY_CONFIG.furniture[this.buildFurniture];
          const hasStock = this.saveData.furnitureInventory[this.buildFurniture] > 0;
          const label = !hasStock
            ? `無「${info.name}」庫存`
            : check.valid
              ? `放置 ${info.name}（${this.previewRotation * 45}°）`
              : (check.reason ?? '碰撞箱重疊，不可擺放');
          this.hud.setPrompt({
            key: 'E',
            label,
            subHint: hasStock ? 'R/滾輪旋轉 45° · Q 收回模式 · X 退出' : '按 B 開啟家具建材店購買',
            valid: hasStock && check.valid,
          });
        } else {
          this.hoveredPoint = null;
          this.houseZone.updatePreview(null, null, 0);
          this.hud.setPrompt({
            key: 'Q',
            label: '瞄準地面或屋內地板擺放家具',
            subHint: 'Q 收回模式 · B 家具建材店 · Tab 切換分類',
            valid: true,
          });
        }
      } else {
        this.hoveredPoint = null;
        this.houseZone.updatePreview(null, null, 0);
        this.updateInteractPrompt();
      }
    }

    const targetedSheepId =
      this.mode === 'playing' && !this.buildMode && this.currentTarget?.type === 'sheep'
        ? this.currentTarget.sheepId ?? null
        : null;
    const targetedWoolId =
      this.mode === 'playing' && !this.buildMode && this.currentTarget?.type === 'wool'
        ? this.currentTarget.woolId ?? null
        : null;
    const ranchShopTargeted =
      this.mode === 'playing' && !this.buildMode && this.currentTarget?.type === 'shop';
    const buildShopTargeted =
      this.mode === 'playing' && !this.buildMode && this.currentTarget?.type === 'build-shop';

    const woolGrowthMult = WEATHER_META[this.saveData.weather].woolBonus;
    this.sheepSystem.update(
      dt,
      this.elapsedSec,
      targetedSheepId,
      targetedWoolId,
      woolGrowthMult,
      (variant) => {
        const info = getWoolVariantInfo(variant);
        this.playTone('upgrade');
        this.hud.showToast(`${info.name}小羊長大了，開始累積羊毛！`, 2400);
      },
    );
    this.sceneManager.update(
      dt,
      this.elapsedSec,
      ranchShopTargeted,
      buildShopTargeted,
      this.saveData.timeOfDay,
      this.saveData.weather,
      this.player.position,
    );
    this.houseZone.setNightLightBoost(this.sceneManager.getNightFactor());
    this.updateAmbientRainAudio(dt);

    this.renderer.render(this.sceneManager.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private updateInteractPrompt(): void {
    if (!this.currentTarget) {
      this.hud.setPrompt(null);
      return;
    }

    if (this.currentTarget.type === 'wool') {
      const label =
        typeof this.currentTarget.interactLabel === 'string' && this.currentTarget.interactLabel
          ? this.currentTarget.interactLabel
          : '撿取羊毛球';
      this.hud.setPrompt({
        key: this.ranchTool === 'hand' ? 'E' : '1',
        label: this.ranchTool === 'hand' ? label : `切換「互動之手」${label}`,
        valid: this.ranchTool === 'hand',
      });
      return;
    }

    if (this.currentTarget.type === 'shop') {
      this.hud.setPrompt({ key: 'E', label: '開啟牧場售貨商店', valid: true });
      return;
    }

    if (this.currentTarget.type === 'build-shop') {
      this.hud.setPrompt({ key: 'E', label: '開啟家具建材店（含小屋擴建）', valid: true });
      return;
    }

    if (this.currentTarget.type === 'furniture' && this.currentTarget.furnitureType) {
      const name = ECONOMY_CONFIG.furniture[this.currentTarget.furnitureType].name;
      if (this.currentTarget.furnitureType === 'bed') {
        this.hud.setPrompt({
          key: 'E',
          label: '睡覺跳過隔天（羊群長毛）',
          subHint: '按 Z 進入自由建造調整家具',
          valid: true,
        });
      } else if (this.currentTarget.furnitureType === 'trough' && this.currentTarget.furnitureId) {
        const charges = this.houseZone.getTroughCharge(this.currentTarget.furnitureId);
        const max = ECONOMY_CONFIG.troughMaxCharges;
        const full = charges >= max;
        this.hud.setPrompt({
          key: full ? '·' : 'E',
          label: full ? `飼料槽已滿（${charges}/${max}）` : `補滿飼料槽（${charges}/${max}）`,
          subHint: `背包飼料 ${this.saveData.feed} 份 · 自動餵食 8.5m 內羊群`,
          valid: !full && this.saveData.feed > 0,
        });
      } else if (this.currentTarget.furnitureType === 'woolbasket' && this.currentTarget.furnitureId) {
        const total = this.houseZone.getBasketWoolTotal(this.currentTarget.furnitureId);
        this.hud.setPrompt({
          key: total > 0 ? 'E' : '·',
          label: total > 0 ? `收取籃內羊毛（${total} 顆）` : '羊毛集中籃（目前為空）',
          subHint: '會自動吸入 9.5m 內掉落的各色羊毛球',
          valid: total > 0,
        });
      } else {
        this.hud.setPrompt({
          key: 'R',
          label: `旋轉「${name}」45°`,
          subHint: '按 Z 進入建造模式可擺放或收回',
          valid: true,
        });
      }
      return;
    }

    if (this.currentTarget.type === 'sheep' && this.currentTarget.sheepId) {
      const s = this.sheepSystem.getSheepStatus(this.currentTarget.sheepId);
      if (!s) {
        this.hud.setPrompt(null);
        return;
      }

      if (this.ranchTool === 'shears') {
        if (s.isLamb) {
          this.hud.setPrompt({
            key: '·',
            label: `${s.variantName}小羊成長中 (${s.growthProgress}%)`,
            subHint: '長大成羊後即可剪毛',
            valid: false,
          });
          return;
        }
        this.hud.setPrompt({
          key: s.readyToShear ? 'E' : '·',
          label: s.readyToShear
            ? `剪下${s.woolName}（售 ${s.woolSellPrice} 金幣）`
            : `${s.variantName}毛量成長中 (${s.woolProgress}%)`,
          valid: s.readyToShear,
        });
        return;
      }

      if (this.ranchTool === 'feed') {
        const hungry = s.hunger < ECONOMY_CONFIG.feedPromptThreshold;
        this.hud.setPrompt({
          key: hungry ? 'E' : '·',
          label: hungry
            ? `餵食${s.variantName}${s.isLamb ? '小羊' : ''}（飽食 ${s.hunger}%）`
            : `${s.variantName}${s.isLamb ? '小羊' : ''}很飽（飽食 ${s.hunger}%）`,
          valid: hungry && this.saveData.feed > 0,
        });
        return;
      }

      // 手持互動之手
      if (s.isLamb) {
        this.hud.setPrompt({
          key: s.hunger < ECONOMY_CONFIG.feedPromptThreshold ? '2' : '·',
          label: `${s.variantName}小羊成長中（${s.growthProgress}%）`,
          subHint: `飽食 ${s.hunger}% · 保持飽食成長更快`,
          valid: true,
        });
      } else if (s.readyToShear) {
        this.hud.setPrompt({
          key: '3',
          label: `${s.variantName}毛量已滿！按 3 剪取${s.woolName}`,
          subHint: `飽食 ${s.hunger}% · 毛量 100%`,
          valid: true,
        });
      } else if (s.hunger < ECONOMY_CONFIG.feedPromptThreshold) {
        this.hud.setPrompt({
          key: '2',
          label: `${s.variantName}餓了！按 2 切換飼料餵食`,
          subHint: `飽食 ${s.hunger}% · 毛量 ${s.woolProgress}%`,
          valid: true,
        });
      } else {
        this.hud.setPrompt({
          key: '·',
          label: `${s.variantName}健康成長中（飽食 ${s.hunger}% · 毛量 ${s.woolProgress}%）`,
          valid: true,
        });
      }
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private handleResize(): void {
    const w = this.mountEl.clientWidth || window.innerWidth;
    const h = Math.max(1, this.mountEl.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
  }

  private ensureAudio(): void {
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') void this.audioCtx.resume();
      this.ensureRainLoop();
      return;
    }
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctor) {
      this.audioCtx = new Ctor();
      this.ensureRainLoop();
    }
  }

  private ensureRainLoop(): void {
    if (!this.audioCtx || this.rainGainNode) return;
    try {
      const sampleRate = this.audioCtx.sampleRate;
      const length = sampleRate * 2;
      const buffer = this.audioCtx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        // 柔和粉紅/褐色濾波噪聲，呈現自然細雨聲
        lastOut = (lastOut + 0.08 * white) / 1.08;
        data[i] = lastOut * 2.4;
      }
      const source = this.audioCtx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = this.audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 920;

      const gain = this.audioCtx.createGain();
      gain.gain.value = 0;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.audioCtx.destination);
      source.start();

      this.rainSourceNode = source;
      this.rainGainNode = gain;
    } catch {
      // 忽略受限環境音訊建立失敗
    }
  }

  private updateAmbientRainAudio(dt: number): void {
    if (!this.rainGainNode || !this.audioCtx || this.audioCtx.state !== 'running') return;
    const shouldRain =
      this.saveData.weather === 'rainy' && !this.muted && this.mode !== 'title';
    const target = shouldRain ? 0.055 : 0;
    const cur = this.rainGainNode.gain.value;
    const next = cur + (target - cur) * Math.min(1, dt * 3.2);
    this.rainGainNode.gain.value = Math.abs(next) < 0.0005 ? 0 : next;
  }

  private playTone(
    kind:
      | 'pickup'
      | 'shear'
      | 'baa'
      | 'coin'
      | 'buy'
      | 'place'
      | 'rotate'
      | 'sleep'
      | 'upgrade'
      | 'step'
      | 'jump'
      | 'open',
  ): void {
    if (this.muted || !this.audioCtx || this.audioCtx.state !== 'running') return;
    const now = this.audioCtx.currentTime;

    const blip = (
      freqStart: number,
      freqEnd: number,
      dur: number,
      vol: number,
      type: OscillatorType = 'triangle',
      delay = 0,
    ) => {
      const osc = this.audioCtx!.createOscillator();
      const gain = this.audioCtx!.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now + delay);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + delay + dur);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.linearRampToValueAtTime(vol, now + delay + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(gain);
      gain.connect(this.audioCtx!.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    switch (kind) {
      case 'pickup':
        blip(540, 890, 0.12, 0.11, 'sine', 0);
        blip(780, 1080, 0.1, 0.07, 'triangle', 0.05);
        break;
      case 'shear':
        blip(1200, 520, 0.07, 0.08, 'sawtooth', 0);
        blip(1050, 440, 0.08, 0.07, 'sawtooth', 0.07);
        break;
      case 'baa':
        blip(280, 240, 0.16, 0.06, 'triangle', 0);
        blip(245, 290, 0.14, 0.05, 'triangle', 0.1);
        break;
      case 'coin':
        blip(988, 1020, 0.09, 0.09, 'sine', 0);
        blip(1319, 1360, 0.18, 0.1, 'sine', 0.06);
        break;
      case 'buy':
        blip(440, 520, 0.1, 0.1, 'triangle', 0);
        blip(554, 660, 0.12, 0.1, 'triangle', 0.07);
        break;
      case 'place':
        blip(190, 95, 0.11, 0.12, 'triangle', 0);
        blip(340, 380, 0.07, 0.05, 'sine', 0.04);
        break;
      case 'rotate':
        blip(620, 740, 0.05, 0.06, 'sine', 0);
        break;
      case 'sleep':
        blip(440, 392, 0.25, 0.08, 'sine', 0);
        blip(330, 262, 0.35, 0.08, 'sine', 0.18);
        break;
      case 'upgrade':
        blip(523, 523, 0.1, 0.1, 'triangle', 0);
        blip(659, 659, 0.1, 0.1, 'triangle', 0.09);
        blip(784, 784, 0.18, 0.11, 'triangle', 0.18);
        break;
      case 'step':
        blip(120, 75, 0.05, 0.03, 'sine', 0);
        break;
      case 'jump':
        blip(180, 340, 0.12, 0.05, 'sine', 0);
        break;
      case 'open':
        blip(380, 520, 0.09, 0.07, 'triangle', 0);
        break;
    }
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.clearTimeout(this.sleepTimerId);

    window.removeEventListener('resize', this.onResizeBound);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('wheel', this.onWheelBound);
    this.renderer.domElement.removeEventListener('click', this.onCanvasClickBound);

    this.player.dispose();
    this.sheepSystem.dispose();
    this.houseZone.dispose();
    this.sceneManager.dispose();
    this.hud.dispose();
    this.ranchShop.dispose();
    this.buildShop.dispose();
    this.goalsModal.dispose();

    if (this.rainSourceNode) {
      try {
        this.rainSourceNode.stop();
        this.rainSourceNode.disconnect();
      } catch {
        // already stopped
      }
      this.rainSourceNode = null;
    }
    if (this.rainGainNode) {
      try {
        this.rainGainNode.disconnect();
      } catch {
        // ignore
      }
      this.rainGainNode = null;
    }

    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }

    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}
