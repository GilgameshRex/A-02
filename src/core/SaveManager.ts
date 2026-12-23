import {
  BUYABLE_FURNITURE_TYPES,
  createDefaultInventory,
  createDefaultSave,
  ECONOMY_CONFIG,
  SAVE_STORAGE_KEY,
  SAVE_VERSION,
  TIME_CONFIG,
  WORLD_CONFIG,
  type BuyableFurnitureType,
  type FurnitureType,
  type PlacedFurnitureItem,
  type SaveData,
  type WoolInventory,
} from '../config/economyConfig';
import {
  generateDailyOrders,
  type DailyOrderItem,
  type DailyOrderKind,
  type DailyRevenueEntry,
  type WeatherType,
} from '../config/goalsConfig';
import { MAX_HOUSE_TIER } from '../config/houseTiers';
import { MAX_PASTURE_TIER } from '../config/pastureTiers';

/**
 * 負責 localStorage 安全讀寫、欄位清洗與舊版格線座標自動遷移為世界座標。
 */
export class SaveManager {
  private memoryFallback: SaveData = createDefaultSave();

  load(): SaveData {
    try {
      const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return this.clone(createDefaultSave());
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const sanitized = this.sanitize(parsed);
      this.memoryFallback = this.clone(sanitized);
      return sanitized;
    } catch {
      return this.clone(this.memoryFallback);
    }
  }

  save(data: SaveData): void {
    const sanitized = this.sanitize({ ...data, version: SAVE_VERSION, updatedAt: Date.now() });
    this.memoryFallback = this.clone(sanitized);
    try {
      window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // 忽略配額或權限限制
    }
  }

  reset(): SaveData {
    const fresh = createDefaultSave();
    this.memoryFallback = this.clone(fresh);
    try {
      window.localStorage.removeItem(SAVE_STORAGE_KEY);
      window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // 忽略儲存限制
    }
    return this.clone(fresh);
  }

  private sanitize(raw: Partial<SaveData>): SaveData {
    const def = createDefaultSave();
    const houseTier = this.clampInt(raw.houseTier ?? def.houseTier, 1, MAX_HOUSE_TIER);
    const pastureTier = this.clampInt(raw.pastureTier ?? def.pastureTier, 1, MAX_PASTURE_TIER);
    const day = this.clampInt(raw.day ?? 1, 1, 9999);
    const weather: WeatherType =
      raw.weather === 'cloudy' || raw.weather === 'rainy' || raw.weather === 'sunny'
        ? raw.weather
        : 'sunny';

    const invDefaults = createDefaultInventory();
    const rawInv = raw.furnitureInventory as Partial<Record<BuyableFurnitureType, number>> | undefined;
    const furnitureInventory = {} as Record<BuyableFurnitureType, number>;
    for (const key of BUYABLE_FURNITURE_TYPES) {
      furnitureInventory[key] = this.clampInt(rawInv?.[key] ?? invDefaults[key], 0, 99);
    }

    const placed: PlacedFurnitureItem[] = [];
    let hasBed = false;

    if (Array.isArray(raw.placedFurniture)) {
      for (const item of raw.placedFurniture) {
        if (!item || typeof item !== 'object') continue;
        const rawType = item.type as string;
        const type: FurnitureType = rawType in ECONOMY_CONFIG.furniture ? (rawType as FurnitureType) : 'crate';

        let x = typeof item.x === 'number' && Number.isFinite(item.x) ? item.x : NaN;
        let z = typeof item.z === 'number' && Number.isFinite(item.z) ? item.z : NaN;
        // 遷移舊版 gridX/gridZ
        if (!Number.isFinite(x) || !Number.isFinite(z)) {
          const h = WORLD_CONFIG.house;
          const usable = 6.8;
          const gx = typeof item.gridX === 'number' ? item.gridX : 0;
          const gz = typeof item.gridZ === 'number' ? item.gridZ : 0;
          x = h.centerX - usable / 2 + (gx + 0.5) * (usable / 4);
          z = h.centerZ - usable / 2 + (gz + 0.5) * (usable / 4);
        }

        const rLimit = WORLD_CONFIG.walkableRadius - 1.0;
        x = Math.min(rLimit, Math.max(-rLimit, x));
        z = Math.min(rLimit, Math.max(-rLimit, z));

        const rotRaw =
          typeof item.rotSteps === 'number' && Number.isFinite(item.rotSteps)
            ? item.rotSteps
            : typeof item.rotation === 'number' && Number.isFinite(item.rotation)
              ? item.rotation * 2
              : 0;
        const rotSteps = ((Math.floor(rotRaw) % 8) + 8) % 8;

        if (type === 'bed') hasBed = true;
        placed.push({
          id: typeof item.id === 'string' && item.id.length > 0 ? item.id : `f_${placed.length + 1}`,
          type,
          x,
          z,
          rotSteps,
        });
      }
    }

    if (!hasBed) {
      placed.unshift({
        id: 'starter_bed',
        type: 'bed',
        x: WORLD_CONFIG.house.centerX - 2.6,
        z: WORLD_CONFIG.house.centerZ - 2.4,
        rotSteps: 0,
      });
    }

    const timeVal =
      typeof raw.timeOfDay === 'number' && Number.isFinite(raw.timeOfDay)
        ? ((raw.timeOfDay % 1) + 1) % 1
        : TIME_CONFIG.morningWakeTime;

    const rawWoolInv = raw.woolInventory as Partial<WoolInventory> | undefined;
    const legacyTotalWool = this.clampInt(raw.wool ?? def.wool, 0, 999_999);
    const woolInventory: WoolInventory = rawWoolInv
      ? {
          white: this.clampInt(rawWoolInv.white ?? 0, 0, 999_999),
          golden: this.clampInt(rawWoolInv.golden ?? 0, 0, 999_999),
          pink: this.clampInt(rawWoolInv.pink ?? 0, 0, 999_999),
        }
      : { white: legacyTotalWool, golden: 0, pink: 0 };
    const totalWool = woolInventory.white + woolInventory.golden + woolInventory.pink;

    const validKinds = new Set<DailyOrderKind>(['shear', 'feed', 'sellWool', 'earnCoins']);
    const dailyOrders: DailyOrderItem[] = Array.isArray(raw.dailyOrders) && raw.dailyOrders.length > 0
      ? raw.dailyOrders
          .filter((o) => o && typeof o === 'object' && validKinds.has(o.kind))
          .map((o, idx) => ({
            id: typeof o.id === 'string' && o.id ? o.id : `d${day}_${idx}`,
            kind: o.kind,
            title: typeof o.title === 'string' ? o.title : '每日目標',
            target: this.clampInt(o.target ?? 1, 1, 9999),
            progress: this.clampInt(o.progress ?? 0, 0, 9999),
            rewardCoins: this.clampInt(o.rewardCoins ?? 0, 0, 9999),
            rewardFeed: this.clampInt(o.rewardFeed ?? 0, 0, 99),
            claimed: Boolean(o.claimed),
          }))
      : generateDailyOrders(day);

    const dailyRevenueLog: DailyRevenueEntry[] = Array.isArray(raw.dailyRevenueLog)
      ? raw.dailyRevenueLog
          .filter((e) => e && typeof e.day === 'number' && typeof e.earned === 'number')
          .map((e) => ({
            day: this.clampInt(e.day, 1, 9999),
            earned: this.clampInt(e.earned, 0, 999_999),
          }))
          .slice(-10)
      : [];

    const claimedMilestones = Array.isArray(raw.claimedMilestones)
      ? Array.from(new Set(raw.claimedMilestones.filter((m): m is string => typeof m === 'string')))
      : [];

    return {
      version: SAVE_VERSION,
      coins: this.clampInt(raw.coins ?? def.coins, 0, 999_999),
      feed: this.clampInt(raw.feed ?? def.feed, 0, 999_999),
      wool: totalWool,
      woolInventory,
      sheep: this.clampInt(raw.sheep ?? def.sheep, 1, ECONOMY_CONFIG.maxSheep),
      totalWoolSold: this.clampInt(raw.totalWoolSold ?? 0, 0, 999_999),
      totalSheared: this.clampInt(raw.totalSheared ?? 0, 0, 999_999),
      totalFed: this.clampInt(raw.totalFed ?? 0, 0, 999_999),
      totalLambsBorn: this.clampInt(raw.totalLambsBorn ?? 0, 0, 999_999),
      totalCoinsEarned: this.clampInt(raw.totalCoinsEarned ?? 0, 0, 9_999_999),
      todayRevenue: this.clampInt(raw.todayRevenue ?? 0, 0, 999_999),
      dailyRevenueLog,
      dailyOrders,
      claimedMilestones,
      houseTier,
      pastureTier,
      weather,
      day,
      timeOfDay: timeVal,
      furnitureInventory,
      placedFurniture: placed,
      updatedAt:
        typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
          ? raw.updatedAt
          : Date.now(),
    };
  }

  private clampInt(value: number, min: number, max: number): number {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, Math.floor(value)));
  }

  private clone(data: SaveData): SaveData {
    return {
      ...data,
      woolInventory: { ...data.woolInventory },
      dailyRevenueLog: data.dailyRevenueLog.map((e) => ({ ...e })),
      dailyOrders: data.dailyOrders.map((o) => ({ ...o })),
      claimedMilestones: [...data.claimedMilestones],
      furnitureInventory: { ...data.furnitureInventory },
      placedFurniture: data.placedFurniture.map((p) => ({ ...p })),
    };
  }
}
