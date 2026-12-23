/**
 * 牧場圍欄擴建階級設定（純設定，禁止反向 import 其他模組）
 * 西側圍欄固定在 minX = 1.3，南側閘門固定在 maxZ = 1.4，
 * 升級時往東(+X)與北(-Z)實際擴大圍欄，確保永遠不會撞到農舍且與步道無縫銜接。
 */

export interface PastureTierConfig {
  tier: number;
  label: string;
  width: number;
  depth: number;
  minX: number;
  maxZ: number;
  maxSheep: number;
  upgradeCost: number;
  description: string;
}

export const PASTURE_ANCHOR_MIN_X = 1.3;
export const PASTURE_ANCHOR_MAX_Z = 1.4;

export const PASTURE_TIERS: readonly PastureTierConfig[] = [
  {
    tier: 1,
    label: 'Lv.1 基礎羊圈',
    width: 13.4,
    depth: 11.2,
    minX: PASTURE_ANCHOR_MIN_X,
    maxZ: PASTURE_ANCHOR_MAX_Z,
    maxSheep: 8,
    upgradeCost: 0,
    description: '溫馨起手羊圈，最多可飼養 8 隻綿羊。',
  },
  {
    tier: 2,
    label: 'Lv.2 寬闊大牧場',
    width: 16.4,
    depth: 13.6,
    minX: PASTURE_ANCHOR_MIN_X,
    maxZ: PASTURE_ANCHOR_MAX_Z,
    maxSheep: 12,
    upgradeCost: 180,
    description: '實體擴大圍欄至 16.4×13.6m，綿羊上限提升至 12 隻。',
  },
  {
    tier: 3,
    label: 'Lv.3 皇家生態牧場',
    width: 19.4,
    depth: 16.0,
    minX: PASTURE_ANCHOR_MIN_X,
    maxZ: PASTURE_ANCHOR_MAX_Z,
    maxSheep: 16,
    upgradeCost: 340,
    description: '寬廣 19.4×16.0m 草場，綿羊上限達 16 隻。',
  },
] as const;

export const MAX_PASTURE_TIER = PASTURE_TIERS[PASTURE_TIERS.length - 1].tier;

export function getPastureTierConfig(tier: number): PastureTierConfig {
  const clamped = Math.min(MAX_PASTURE_TIER, Math.max(1, Math.floor(tier)));
  return PASTURE_TIERS.find((item) => item.tier === clamped) ?? PASTURE_TIERS[0];
}

export function getNextPastureTierConfig(tier: number): PastureTierConfig | null {
  const current = getPastureTierConfig(tier);
  return PASTURE_TIERS.find((item) => item.tier === current.tier + 1) ?? null;
}

export function getPastureGeometry(tier: number) {
  const cfg = getPastureTierConfig(tier);
  const minX = cfg.minX;
  const maxX = cfg.minX + cfg.width;
  const maxZ = cfg.maxZ;
  const minZ = cfg.maxZ - cfg.depth;
  return {
    cfg,
    minX,
    maxX,
    minZ,
    maxZ,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
  };
}
