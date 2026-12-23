/**
 * 房屋坪數階級與實際 3D 建築尺寸設定（純設定，禁止反向 import 其他模組）
 * 升級階級時，農舍地板、牆壁、門廊與屋頂會真實同步擴大。
 */

export interface HouseTierConfig {
  tier: number;
  label: string;
  gridCols: number;
  gridRows: number;
  displayPing: number;
  upgradeCost: number;
  /** 3D 農舍實際寬度(X)與深度(Z)（公尺） */
  houseWidth: number;
  houseDepth: number;
  /** 室內燈光照範圍 */
  lightDistance: number;
  description: string;
}

export const HOUSE_TIERS: readonly HouseTierConfig[] = [
  {
    tier: 1,
    label: 'Lv.1 小木屋',
    gridCols: 4,
    gridRows: 4,
    displayPing: 16,
    upgradeCost: 0,
    houseWidth: 8.8,
    houseDepth: 8.8,
    lightDistance: 14,
    description: '溫馨 4×4 格線空間，屋內外只要不重疊即可自由擺放。',
  },
  {
    tier: 2,
    label: 'Lv.2 寬敞農舍',
    gridCols: 5,
    gridRows: 5,
    displayPing: 25,
    upgradeCost: 140,
    houseWidth: 11.0,
    houseDepth: 10.6,
    lightDistance: 18,
    description: '實際擴大農舍牆體與地板至 11×10.6m（25 坪）。',
  },
  {
    tier: 3,
    label: 'Lv.3 牧場莊園',
    gridCols: 6,
    gridRows: 6,
    displayPing: 36,
    upgradeCost: 280,
    houseWidth: 13.2,
    houseDepth: 12.4,
    lightDistance: 22,
    description: '豪華 13.2×12.4m 大莊園（36 坪），空間寬敞氣派。',
  },
] as const;

export const MAX_HOUSE_TIER = HOUSE_TIERS[HOUSE_TIERS.length - 1].tier;

export function getHouseTierConfig(tier: number): HouseTierConfig {
  const clamped = Math.min(MAX_HOUSE_TIER, Math.max(1, Math.floor(tier)));
  return HOUSE_TIERS.find((item) => item.tier === clamped) ?? HOUSE_TIERS[0];
}

export function getNextHouseTierConfig(tier: number): HouseTierConfig | null {
  const current = getHouseTierConfig(tier);
  return HOUSE_TIERS.find((item) => item.tier === current.tier + 1) ?? null;
}
