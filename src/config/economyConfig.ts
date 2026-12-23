/**
 * 養羊經濟數值、家具分類與碰撞尺寸、晝夜節奏與世界佈局設定（純資料與型別，禁止反向 import）
 */

import {
  generateDailyOrders,
  type DailyOrderItem,
  type DailyRevenueEntry,
  type WeatherType,
} from './goalsConfig';

export type SheepVariant = 'white' | 'golden' | 'pink';

export type FurnitureType =
  | 'crate'
  | 'haybale'
  | 'lamp'
  | 'postlamp'
  | 'chair'
  | 'table'
  | 'fence'
  | 'trough'
  | 'woolbasket'
  | 'flowerbox'
  | 'bed';

export type BuyableFurnitureType = Exclude<FurnitureType, 'bed'>;
export type FurnitureCategory = 'storage' | 'lighting' | 'seating' | 'farm' | 'sleep';
export type BuildCategoryTab = Exclude<FurnitureCategory, 'sleep'>;

export interface FurnitureCatalogItem {
  id: FurnitureType;
  category: FurnitureCategory;
  name: string;
  cost: number;
  description: string;
  buyable: boolean;
  /** 未旋轉時的半寬(X)、高度(Y)、半深(Z)，用於碰撞箱防重疊與預覽盒 */
  halfW: number;
  height: number;
  halfD: number;
  /** 擺放後是否也阻擋玩家穿過 */
  solidToPlayer: boolean;
}

export const FURNITURE_CATEGORIES: readonly { id: BuildCategoryTab; label: string }[] = [
  { id: 'storage', label: '收納' },
  { id: 'lighting', label: '照明' },
  { id: 'seating', label: '桌椅' },
  { id: 'farm', label: '農場裝飾' },
] as const;

export const BUYABLE_FURNITURE_TYPES: readonly BuyableFurnitureType[] = [
  'crate',
  'haybale',
  'lamp',
  'postlamp',
  'chair',
  'table',
  'fence',
  'trough',
  'woolbasket',
  'flowerbox',
] as const;

export const SHEEP_VARIANTS: readonly {
  id: SheepVariant;
  name: string;
  woolName: string;
  woolHex: number;
  uiColor: string;
  sellPrice: number;
  spawnWeight: number;
}[] = [
  { id: 'white', name: '白綿羊', woolName: '白羊毛', woolHex: 0xfbf6ea, uiColor: '#fbf5e8', sellPrice: 18, spawnWeight: 72 },
  { id: 'golden', name: '金毛羊', woolName: '金羊毛', woolHex: 0xf4cd64, uiColor: '#f5cc60', sellPrice: 36, spawnWeight: 20 },
  { id: 'pink', name: '櫻粉羊', woolName: '櫻粉毛', woolHex: 0xf2b5c6, uiColor: '#f2b1c4', sellPrice: 55, spawnWeight: 8 },
] as const;

export interface PlacedFurnitureItem {
  id: string;
  type: FurnitureType;
  x: number; // 世界座標 X
  z: number; // 世界座標 Z
  rotSteps: number; // 0..7（每步 45°）
  // 舊版相容遷移欄位（讀取時自動轉成 x, z）
  gridX?: number;
  gridZ?: number;
  rotation?: number;
}

export interface WoolInventory {
  white: number;
  golden: number;
  pink: number;
}

export interface SaveData {
  version: number;
  coins: number;
  feed: number;
  wool: number;
  woolInventory: WoolInventory;
  sheep: number;
  totalWoolSold: number;
  totalSheared: number;
  totalFed: number;
  totalLambsBorn: number;
  totalCoinsEarned: number;
  todayRevenue: number;
  dailyRevenueLog: DailyRevenueEntry[];
  dailyOrders: DailyOrderItem[];
  claimedMilestones: string[];
  houseTier: number;
  pastureTier: number;
  weather: WeatherType;
  day: number;
  timeOfDay: number;
  furnitureInventory: Record<BuyableFurnitureType, number>;
  placedFurniture: PlacedFurnitureItem[];
  updatedAt: number;
}

export const SAVE_STORAGE_KEY = 'woolly_meadow_step1_save_v1';
export const SAVE_VERSION = 6;

export const TIME_CONFIG = {
  fullDayDurationSec: 180,
  morningWakeTime: 0.27,
  overnightWoolBonusFed: 65,
  overnightWoolBonusHungry: 25,
  overnightHungerDrain: 24,
} as const;

export const ECONOMY_CONFIG = {
  // 初始資源
  initialCoins: 120,
  initialFeed: 12,
  initialWool: 0,
  initialSheep: 3,

  // 羊隻上限與生理／繁殖節奏（實際上限依牧場階級 8 / 12 / 16 控管）
  maxSheep: 16,
  maxWoolBallsOnGround: 24,
  hungerMax: 100,
  hungerDrainPerSec: 1.5,
  feedRestoreAmount: 45,
  feedPromptThreshold: 78,
  woolGrowPerSecFed: 8.5,
  woolGrowPerSecHungry: 1.4,
  lambGrowPerSecFed: 2.2,
  lambGrowPerSecHungry: 0.55,
  overnightLambGrowthFed: 55,
  overnightLambGrowthHungry: 20,
  breedCheckIntervalSec: 34,
  breedHungerThreshold: 55,
  initialReadyWoolSheepCount: 1,

  // 買賣價格與牧場自動化參數
  woolSellPrice: 18,
  feedBundleCost: 14,
  feedBundleAmount: 5,
  sheepBuyCost: 90,
  troughMaxCharges: 5,
  troughAutoFeedRadius: 8.5,
  troughAutoFeedThreshold: 62,
  troughAutoFeedIntervalSec: 2.5,
  woolBasketCollectRadius: 9.5,
  woolBasketCollectIntervalSec: 2.0,

  // 家具目錄（建造模式與家具建材店專用）
  furniture: {
    crate: {
      id: 'crate',
      category: 'storage',
      name: '儲物木箱',
      cost: 20,
      description: '經典木造箱體，可自由放置於屋內或戶外',
      buyable: true,
      halfW: 0.44,
      height: 0.8,
      halfD: 0.44,
      solidToPlayer: true,
    },
    haybale: {
      id: 'haybale',
      category: 'storage',
      name: '金色乾草捆',
      cost: 16,
      description: '紮實稻草堆，替羊圈增添濃濃田園氣息',
      buyable: true,
      halfW: 0.56,
      height: 0.62,
      halfD: 0.38,
      solidToPlayer: true,
    },
    lamp: {
      id: 'lamp',
      category: 'lighting',
      name: '暖光落地燈',
      cost: 35,
      description: '夜晚自動提亮，適合溫馨室內角落',
      buyable: true,
      halfW: 0.3,
      height: 1.52,
      halfD: 0.3,
      solidToPlayer: true,
    },
    postlamp: {
      id: 'postlamp',
      category: 'lighting',
      name: '農場木柱路燈',
      cost: 45,
      description: '高挑木燈柱，照亮夜晚的牧場小徑與廣場',
      buyable: true,
      halfW: 0.28,
      height: 2.75,
      halfD: 0.28,
      solidToPlayer: true,
    },
    chair: {
      id: 'chair',
      category: 'seating',
      name: '原木椅子',
      cost: 25,
      description: '可按 R 或滑鼠滾輪調整 45° 朝向',
      buyable: true,
      halfW: 0.32,
      height: 1.0,
      halfD: 0.32,
      solidToPlayer: true,
    },
    table: {
      id: 'table',
      category: 'seating',
      name: '農場長木桌',
      cost: 48,
      description: '寬敞實木桌，適合屋內餐桌或庭院野餐',
      buyable: true,
      halfW: 0.85,
      height: 0.82,
      halfD: 0.48,
      solidToPlayer: true,
    },
    fence: {
      id: 'fence',
      category: 'farm',
      name: '裝飾木柵欄',
      cost: 18,
      description: '雙柱橫桿木圍欄，自由規劃步道與花園邊界',
      buyable: true,
      halfW: 1.05,
      height: 1.05,
      halfD: 0.14,
      solidToPlayer: true,
    },
    trough: {
      id: 'trough',
      category: 'farm',
      name: '機能飼料槽',
      cost: 55,
      description: '按 E 補滿飼料（最多 5 份），會自動餵飽 8.5m 內飢餓羊群',
      buyable: true,
      halfW: 0.86,
      height: 0.62,
      halfD: 0.38,
      solidToPlayer: true,
    },
    woolbasket: {
      id: 'woolbasket',
      category: 'farm',
      name: '羊毛集中籃',
      cost: 65,
      description: '自動吸入 9.5m 內掉落的羊毛球，靠近按 E 一鍵全收',
      buyable: true,
      halfW: 0.48,
      height: 0.68,
      halfD: 0.48,
      solidToPlayer: true,
    },
    flowerbox: {
      id: 'flowerbox',
      category: 'farm',
      name: '向日葵花箱',
      cost: 22,
      description: '盛開白菊與金黃花朵，點綴小屋門廊或圍欄旁',
      buyable: true,
      halfW: 0.62,
      height: 0.78,
      halfD: 0.28,
      solidToPlayer: true,
    },
    bed: {
      id: 'bed',
      category: 'sleep',
      name: '牧場木床',
      cost: 0,
      description: '互動之手對準按 E 睡覺跳過隔天',
      buyable: false,
      halfW: 0.56,
      height: 0.76,
      halfD: 0.74,
      solidToPlayer: true,
    },
  } as Record<FurnitureType, FurnitureCatalogItem>,
} as const;

export const INTERACTION_CONFIG = {
  raycastDistance: 5.5,
  placementDistance: 9.0,
  woolTag: 'wool',
  sheepTag: 'sheep',
  ranchShopTag: 'shop',
  buildShopTag: 'build-shop',
  furnitureTag: 'furniture',
} as const;

export const WORLD_CONFIG = {
  groundSize: 120,
  walkableRadius: 34,

  house: {
    centerX: -9.5,
    centerZ: -7.5,
    width: 8.8,
    depth: 8.8,
    wallHeight: 3.5,
    wallThickness: 0.36,
    doorWidth: 2.0,
    doorHeight: 2.4,
    porchDepth: 2.0,
    floorElevation: 0.22,
  },

  pasture: {
    centerX: 8.0,
    centerZ: -4.2,
    width: 13.4,
    depth: 11.2,
    gateWidth: 2.2,
    fenceHeight: 1.18,
    postSpacing: 2.2,
  },

  // 雙店鋪直接擺在出生點後方左右兩側，面向出生點 (-Z)
  ranchShop: {
    centerX: -3.0,
    centerZ: 15.2,
    rotY: Math.PI,
  },
  buildShop: {
    centerX: 3.0,
    centerZ: 15.2,
    rotY: Math.PI,
  },

  playerSpawn: {
    x: 0.0,
    z: 11.8,
    yaw: 0.0,
    pitch: -0.04,
  },
} as const;

export function createDefaultInventory(): Record<BuyableFurnitureType, number> {
  return {
    crate: 1,
    haybale: 1,
    lamp: 1,
    postlamp: 1,
    chair: 1,
    table: 0,
    fence: 2,
    trough: 1,
    woolbasket: 1,
    flowerbox: 1,
  };
}

export function getWoolVariantInfo(variant: SheepVariant) {
  return SHEEP_VARIANTS.find((v) => v.id === variant) ?? SHEEP_VARIANTS[0];
}

export function calcWoolInventoryValue(inv: WoolInventory): number {
  return inv.white * 18 + inv.golden * 36 + inv.pink * 55;
}

export function createDefaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    coins: ECONOMY_CONFIG.initialCoins,
    feed: ECONOMY_CONFIG.initialFeed,
    wool: ECONOMY_CONFIG.initialWool,
    woolInventory: { white: 0, golden: 0, pink: 0 },
    sheep: ECONOMY_CONFIG.initialSheep,
    totalWoolSold: 0,
    totalSheared: 0,
    totalFed: 0,
    totalLambsBorn: 0,
    totalCoinsEarned: 0,
    todayRevenue: 0,
    dailyRevenueLog: [],
    dailyOrders: generateDailyOrders(1),
    claimedMilestones: [],
    houseTier: 1,
    pastureTier: 1,
    weather: 'sunny',
    day: 1,
    timeOfDay: TIME_CONFIG.morningWakeTime,
    furnitureInventory: createDefaultInventory(),
    placedFurniture: [
      {
        id: 'starter_bed',
        type: 'bed',
        x: WORLD_CONFIG.house.centerX - 2.6,
        z: WORLD_CONFIG.house.centerZ - 2.4,
        rotSteps: 0,
      },
    ],
    updatedAt: Date.now(),
  };
}
