/**
 * 天氣系統、每日訂單、牧場里程碑與每日營收曲線型別與設定（純資料與型別，禁止反向 import）
 */

export type WeatherType = 'sunny' | 'cloudy' | 'rainy';

export const WEATHER_META: Record<
  WeatherType,
  { label: string; woolBonus: number; weight: number; description: string }
> = {
  sunny: { label: '晴天', woolBonus: 1.0, weight: 52, description: '陽光普照，牧場明亮宜人' },
  cloudy: { label: '多雲', woolBonus: 1.06, weight: 26, description: '微風涼爽，綿羊悠閒吃草' },
  rainy: { label: '細雨', woolBonus: 1.18, weight: 22, description: '青草滋潤，羊毛成長 +18%' },
};

export function rollNextWeather(day: number): WeatherType {
  // 第 1 天預設晴朗，後續依權重自然切換
  if (day <= 1) return 'sunny';
  const total = WEATHER_META.sunny.weight + WEATHER_META.cloudy.weight + WEATHER_META.rainy.weight;
  let r = Math.random() * total;
  for (const type of ['sunny', 'cloudy', 'rainy'] as WeatherType[]) {
    r -= WEATHER_META[type].weight;
    if (r <= 0) return type;
  }
  return 'sunny';
}

export type DailyOrderKind = 'shear' | 'feed' | 'sellWool' | 'earnCoins';

export interface DailyOrderItem {
  id: string;
  kind: DailyOrderKind;
  title: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardFeed: number;
  claimed: boolean;
}

export interface DailyRevenueEntry {
  day: number;
  earned: number;
}

export interface MilestoneDefinition {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
}

export const MILESTONE_DEFINITIONS: readonly MilestoneDefinition[] = [
  {
    id: 'first_shear',
    title: '牧場新手剪毛師',
    description: '累計幫綿羊剪毛 3 次',
    rewardCoins: 45,
  },
  {
    id: 'sheep_5',
    title: '熱鬧羊群',
    description: '牧場綿羊數量達到 5 隻',
    rewardCoins: 70,
  },
  {
    id: 'first_lamb',
    title: '新生命誕生',
    description: '牧場自然繁殖誕生 1 隻小羊',
    rewardCoins: 80,
  },
  {
    id: 'furniture_4',
    title: '田園佈置家',
    description: '在屋內或戶外累計擺放 4 件家具',
    rewardCoins: 60,
  },
  {
    id: 'earn_300',
    title: '羊毛小富翁',
    description: '累計賺取 300 金幣收益',
    rewardCoins: 100,
  },
  {
    id: 'house_lv2',
    title: '寬敞農舍落成',
    description: '將小屋擴建至 Lv.2 寬敞農舍',
    rewardCoins: 120,
  },
  {
    id: 'pasture_lv2',
    title: '牧場擴大營運',
    description: '將羊圈擴建至 Lv.2 寬闊大牧場',
    rewardCoins: 120,
  },
  {
    id: 'earn_800',
    title: '牧場大亨',
    description: '累計賺取 800 金幣收益',
    rewardCoins: 200,
  },
] as const;

export function generateDailyOrders(day: number): DailyOrderItem[] {
  const scale = Math.min(2.2, 1 + (Math.max(1, day) - 1) * 0.14);
  const shearTarget = Math.max(2, Math.round(2 * scale));
  const feedTarget = Math.max(2, Math.round(2 * scale));
  const earnTarget = Math.max(40, Math.round((45 * scale) / 5) * 5);

  return [
    {
      id: `d${day}_shear`,
      kind: 'shear',
      title: `今日剪毛 ${shearTarget} 次`,
      target: shearTarget,
      progress: 0,
      rewardCoins: 24 + Math.round(scale * 12),
      rewardFeed: 2,
      claimed: false,
    },
    {
      id: `d${day}_feed`,
      kind: 'feed',
      title: `今日餵食羊群 ${feedTarget} 次`,
      target: feedTarget,
      progress: 0,
      rewardCoins: 18 + Math.round(scale * 8),
      rewardFeed: 3,
      claimed: false,
    },
    {
      id: `d${day}_earn`,
      kind: 'earnCoins',
      title: `今日售毛賺取 ${earnTarget} 金幣`,
      target: earnTarget,
      progress: 0,
      rewardCoins: 30 + Math.round(scale * 18),
      rewardFeed: 0,
      claimed: false,
    },
  ];
}
