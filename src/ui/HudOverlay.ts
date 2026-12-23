import {
  ECONOMY_CONFIG,
  FURNITURE_CATEGORIES,
  type FurnitureCategory,
  type FurnitureType,
  type SaveData,
} from '../config/economyConfig';
import { WEATHER_META, type WeatherType } from '../config/goalsConfig';
import type { HouseTierConfig } from '../config/houseTiers';

export type GameMode = 'title' | 'playing' | 'paused' | 'shop' | 'buildShop' | 'goals';
export type RanchTool = 'hand' | 'feed' | 'shears';
export type BuildCategoryTab = Exclude<FurnitureCategory, 'sleep'>;

export interface CrosshairPrompt {
  key: string;
  label: string;
  subHint?: string;
  valid?: boolean;
}

export interface HudCallbacks {
  onStart: () => void;
  onResume: () => void;
  onToggleMute: () => void;
  onPauseClick: () => void;
  onResetSave: () => void;
  onSelectRanchTool: (tool: RanchTool) => void;
  onEnterBuildMode: () => void;
  onExitBuildMode: () => void;
  onToggleRemoveMode: () => void;
  onOpenBuildShop: () => void;
  onOpenGoals: () => void;
  onSelectBuildCategory: (cat: BuildCategoryTab) => void;
  onSelectBuildFurniture: (type: Exclude<FurnitureType, 'bed'>) => void;
}

const ICONS = {
  coin: `<svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none"><circle cx="12" cy="12" r="9.5" fill="#e9b43a" stroke="#9e6d12" stroke-width="1.6"/><circle cx="12" cy="12" r="6" stroke="#fff2bd" stroke-width="1.4" opacity="0.8"/><path d="M12 8.5v7M9.8 10.6h4.4" stroke="#7c4f08" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  wool: `<svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none"><circle cx="9.2" cy="12.5" r="4.6" fill="#fbf5e8" stroke="#c7b698" stroke-width="1.3"/><circle cx="14.8" cy="12.8" r="4.4" fill="#fbf5e8" stroke="#c7b698" stroke-width="1.3"/><circle cx="12" cy="8.8" r="4.6" fill="#fffaf0" stroke="#c7b698" stroke-width="1.3"/><circle cx="12" cy="13.2" r="3.8" fill="#fffaf0"/></svg>`,
  feedMini: `<svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none"><path d="M5 10.5h14l-1.5 9.2a1.5 1.5 0 0 1-1.5 1.3H8a1.5 1.5 0 0 1-1.5-1.3L5 10.5Z" fill="#d9a452" stroke="#855b22" stroke-width="1.5"/><path d="M8 10.5c0-3 1.8-6 4-6s4 3 4 6" stroke="#e8c87e" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  sheep: `<svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none"><circle cx="10.2" cy="12.5" r="5.6" fill="#fbf5e8" stroke="#b9a88b" stroke-width="1.3"/><circle cx="15.2" cy="12.2" r="3.2" fill="#3a332f"/><circle cx="16.2" cy="11.6" r="0.8" fill="#fff5df"/><path d="M8 17.5v2.5M12.5 17.5v2.5" stroke="#2d2622" stroke-width="2" stroke-linecap="round"/></svg>`,
  house: `<svg viewBox="0 0 24 24" class="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 9-7 9 7"/><path d="M5 10v10h14V10"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0 text-[#ffd56a]" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4" fill="#ffd56a"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>`,
  dusk: `<svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0 text-[#ff9f66]" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 10a4 4 0 0 1 4 4H8a4 4 0 0 1 4-4Z" fill="#ff9f66"/><path d="M3 17h18M6 20h12M12 4v3M5.5 7.5l2 2M18.5 7.5l-2 2"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0 text-[#b7d2ff]" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20.2 14.3A8.2 8.2 0 1 1 9.7 3.8a6.8 6.8 0 0 0 10.5 10.5Z" fill="#b7d2ff"/></svg>`,
  soundOn: `<svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.2a9 9 0 0 1 0 13.6"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M8 6v12"/><path d="M16 6v12"/></svg>`,
  cloud: `<svg viewBox="0 0 24 24" class="h-3.5 w-3.5 shrink-0 text-[#cbd9e6]" fill="currentColor"><path d="M7.5 18h9a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 6.5 9.2 3.5 3.5 0 0 0 7.5 18Z"/></svg>`,
  rain: `<svg viewBox="0 0 24 24" class="h-3.5 w-3.5 shrink-0 text-[#9bc6ff]" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path fill="#9bc6ff" stroke="none" d="M7.5 13.5h9a3.5 3.5 0 0 0 .5-6.96A5 5 0 0 0 7.3 5.8 3.2 3.2 0 0 0 7.5 13.5Z"/><path d="M8.5 16.5l-1 3M12.5 16.5l-1 3M16.5 16.5l-1 3"/></svg>`,
  goals: `<svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`,
};

// 工具欄與家具列專用大圖示
const SLOT_ICONS = {
  hand: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><path d="M10.5 16.5V9.8a1.7 1.7 0 1 1 3.4 0v5.1m0-7.2a1.7 1.7 0 1 1 3.4 0v7.2m0-6.2a1.7 1.7 0 1 1 3.4 0v6.2m0-3.2a1.65 1.65 0 1 1 3.3 0v6.9c0 4.8-3.3 8.2-7.8 8.2-3.4 0-5.8-1.6-7.6-4.7l-2.6-4.3a1.7 1.7 0 0 1 2.7-2l1.8 1.6" stroke="#fff3d6" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" fill="#f5d1a6"/></svg>`,
  feed: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><path d="M6.5 13h19l-2 12a2.2 2.2 0 0 1-2.2 1.9H10.7a2.2 2.2 0 0 1-2.2-1.9L6.5 13Z" fill="#dca44c" stroke="#784f18" stroke-width="2"/><path d="M10.5 13c0-3.8 2.4-7 5.5-7s5.5 3.2 5.5 7" stroke="#f5d582" stroke-width="2.2" stroke-linecap="round"/><path d="M12.5 18.5c1.2 1.2 2.3 1.8 3.5 1.8s2.3-.6 3.5-1.8" stroke="#6c4310" stroke-width="2" stroke-linecap="round"/></svg>`,
  shears: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><circle cx="9.5" cy="22.5" r="3.8" stroke="#f3cf74" stroke-width="2.2"/><circle cx="22.5" cy="22.5" r="3.8" stroke="#f3cf74" stroke-width="2.2"/><path d="M12 19.6 22 6.8M20 19.6 10 6.8" stroke="#e4eef7" stroke-width="2.6" stroke-linecap="round"/><circle cx="16" cy="14.5" r="1.7" fill="#5e6b78"/></svg>`,
  crate: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><rect x="5" y="6" width="22" height="20" rx="2" fill="#ba864b" stroke="#684320" stroke-width="2"/><path d="M5 12h22M5 20h22M9 6l14 20" stroke="#684320" stroke-width="2"/></svg>`,
  haybale: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><rect x="4" y="10" width="24" height="14" rx="2" fill="#deb74c" stroke="#8a641b" stroke-width="2"/><path d="M11 10v14M21 10v14" stroke="#8f5f29" stroke-width="2.2"/></svg>`,
  lamp: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><path d="M11 6h10l3 9H8l3-9Z" fill="#ffdf94" stroke="#8a6220" stroke-width="1.8"/><path d="M16 15v11M11 26h10" stroke="#453b31" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  postlamp: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><path d="M10 27V7h12v4" stroke="#f0d399" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><rect x="19" y="11" width="6" height="7" rx="1" fill="#ffe194" stroke="#453b31" stroke-width="1.5"/></svg>`,
  chair: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><rect x="9" y="6" width="14" height="10" rx="1.5" fill="#a87442" stroke="#5d3a1a" stroke-width="2"/><path d="M7 18h18v3H7z" fill="#b98552" stroke="#5d3a1a" stroke-width="1.8"/><path d="M9 21v6M23 21v6" stroke="#5d3a1a" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  table: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><rect x="3" y="11" width="26" height="4.5" rx="1.2" fill="#ba864b" stroke="#613f22" stroke-width="2"/><path d="M7 15.5V25M25 15.5V25M7 20.5h18" stroke="#613f22" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  fence: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><rect x="4" y="7" width="4.5" height="19" rx="1" fill="#7a512a"/><rect x="23.5" y="7" width="4.5" height="19" rx="1" fill="#7a512a"/><rect x="3" y="12" width="26" height="3.2" rx="1" fill="#c2935c"/><rect x="3" y="19" width="26" height="3.2" rx="1" fill="#c2935c"/></svg>`,
  trough: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><path d="M5 13h22l-2 9H7l-2-9Z" fill="#ba864b" stroke="#613f22" stroke-width="2"/><path d="M7 13h18c-1.5-3.2-16.5-3.2-18 0Z" fill="#e9c153"/><path d="M9 22v4M23 22v4" stroke="#613f22" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  woolbasket: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><circle cx="12" cy="12" r="4" fill="#fbf5e8"/><circle cx="19.5" cy="11.5" r="3.8" fill="#f5cc60"/><circle cx="15.8" cy="14" r="3.5" fill="#fffaf0"/><path d="M5 15h22l-2.6 11H7.6L5 15Z" fill="#bd8b52" stroke="#6e4720" stroke-width="2" stroke-linejoin="round"/><path d="M4.5 15h23" stroke="#5d3917" stroke-width="2.6" stroke-linecap="round"/></svg>`,
  flowerbox: `<svg viewBox="0 0 32 32" class="h-7 w-7" fill="none"><rect x="4" y="17" width="24" height="9" rx="1.5" fill="#ba864b" stroke="#684320" stroke-width="2"/><circle cx="10" cy="11" r="4" fill="#f4c430"/><circle cx="22" cy="11" r="4" fill="#f4c430"/><circle cx="16" cy="13" r="3" fill="#faf6eb"/></svg>`,
};

/**
 * 外層低遮蔽 HUD：資源列、晝夜時鐘、屋內 Z/X 建造模式按鈕、圖形化物品欄（含選取浮動名稱標籤）。
 */
export class HudOverlay {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  private statsBar!: HTMLElement;
  private houseBadge!: HTMLElement;
  private houseBadgeText!: HTMLElement;
  private topRightBar!: HTMLElement;
  private buildToggleWrap!: HTMLElement;
  private enterBuildBtn!: HTMLButtonElement;
  private buildActiveActions!: HTMLElement;
  private ranchHotbar!: HTMLElement;
  private buildDock!: HTMLElement;
  private buildCatTabs!: HTMLElement;
  private buildItemSlots!: HTMLElement;

  private clockIcon!: HTMLElement;
  private clockText!: HTMLElement;
  private weatherBadge!: HTMLElement;
  private goalsBtn!: HTMLButtonElement;
  private goalsBadge!: HTMLElement;
  private coinVal!: HTMLElement;
  private woolVal!: HTMLElement;
  private woolRareWrap!: HTMLElement;
  private feedVal!: HTMLElement;
  private sheepVal!: HTMLElement;
  private muteBtn!: HTMLButtonElement;

  private crosshairWrap!: HTMLElement;
  private crosshairRing!: HTMLElement;
  private interactPrompt!: HTMLElement;
  private interactKey!: HTMLElement;
  private interactText!: HTMLElement;
  private interactSub!: HTMLElement;

  private sleepCurtain!: HTMLElement;
  private sleepTitle!: HTMLElement;
  private sleepSub!: HTMLElement;

  private titleOverlay!: HTMLElement;
  private pauseOverlay!: HTMLElement;
  private pauseResetBtn!: HTMLButtonElement;
  private toastContainer!: HTMLElement;

  private resetArmed = false;
  private resetTimer = 0;
  private toastTimer = 0;
  private lastPhase: 'day' | 'dusk' | 'night' = 'day';

  private currentRanchTool: RanchTool = 'hand';
  private currentBuildCategory: BuildCategoryTab = 'storage';
  private currentBuildFurniture: Exclude<FurnitureType, 'bed'> = 'crate';
  private isBuildMode = false;
  private isRemoveMode = false;
  private removeModeBtn!: HTMLButtonElement;
  private latestSave: SaveData | null = null;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.render();
  }

  private render(): void {
    this.root.innerHTML = `
      <!-- 左上資源狀態列 -->
      <div id="hud-left-stack" class="hidden absolute top-4 left-4 flex flex-col items-start gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <div class="hud-panel flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm">
            ${ICONS.coin}
            <span class="text-xs text-[#dfd1b5]">金幣</span>
            <span id="hud-coins" class="min-w-[2.2ch] text-right font-bold tabular-nums text-[#ffd873]">0</span>
          </div>
          <div class="hud-panel flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm">
            ${ICONS.wool}
            <span class="text-xs text-[#dfd1b5]">羊毛</span>
            <span id="hud-wool" class="min-w-[1.8ch] text-right font-bold tabular-nums text-[#fff6e4]">0</span>
            <span id="hud-wool-rare" class="hidden items-center gap-1 pl-0.5 text-[11px] font-bold tabular-nums"></span>
          </div>
          <div class="hud-panel flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm">
            ${ICONS.feedMini}
            <span class="text-xs text-[#dfd1b5]">飼料</span>
            <span id="hud-feed" class="min-w-[1.8ch] text-right font-bold tabular-nums text-[#f2ca7d]">0</span>
          </div>
          <div class="hud-panel flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm">
            ${ICONS.sheep}
            <span class="text-xs text-[#dfd1b5]">綿羊</span>
            <span id="hud-sheep" class="min-w-[1.5ch] text-right font-bold tabular-nums text-[#e6f0c9]">0</span>
          </div>
        </div>

        <div id="hud-house-badge" class="hidden hud-panel flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#f5dfb0]">
          ${ICONS.house}
          <span id="hud-house-text">Lv.1 小木屋 · 4×4 格</span>
        </div>

        <!-- 踏進小屋時顯示的 [Z] 建造模式 / [X] 退出建造模式 按鈕區 -->
        <div id="hud-build-toggle" class="pointer-events-auto hidden flex items-center gap-2">
          <button id="btn-enter-build" type="button"
            class="cta-amber flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold tracking-wide">
            <span class="rounded bg-black/20 px-1.5 py-0.5 text-[10px]">Z</span>
            <span>建造模式</span>
          </button>

          <div id="build-active-actions" class="hidden flex items-center gap-2">
            <button id="btn-toggle-remove" type="button"
              class="btn-wood flex cursor-pointer items-center gap-1.5 rounded-lg border-[#e0715b]/45 px-3 py-1.5 text-xs font-bold text-[#ffd8ce]">
              <span class="rounded bg-black/35 px-1.5 py-0.5 text-[10px] text-[#ffafa0]">Q</span>
              <span id="btn-toggle-remove-label">收回模式</span>
            </button>
            <button id="btn-open-build-shop" type="button"
              class="cta-amber flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold tracking-wide">
              <span class="rounded bg-black/20 px-1.5 py-0.5 text-[10px]">B</span>
              <span>家具 / 擴建商店</span>
            </button>
            <button id="btn-exit-build" type="button"
              class="btn-wood flex cursor-pointer items-center gap-1.5 rounded-lg border-[#e0715b]/60 px-3 py-1.5 text-xs font-bold text-[#ffd8ce]">
              <span class="rounded bg-black/35 px-1.5 py-0.5 text-[10px] text-[#ffafa0]">X</span>
              <span>退出建造模式</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 右上角晝夜時鐘、天氣、目標面板與靜音/暫停按鈕 -->
      <div id="hud-actions" class="pointer-events-auto hidden absolute top-4 right-4 flex items-center gap-2">
        <div class="hud-panel flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-bold text-[#fff1d0]">
          <span id="hud-clock-icon">${ICONS.sun}</span>
          <span id="hud-clock-text" class="tabular-nums tracking-wide">第 1 天 · 06:30</span>
          <span class="h-3.5 w-px bg-[#e5c27b]/30"></span>
          <span id="hud-weather-badge" class="inline-flex items-center gap-1 text-[11px] font-semibold text-[#d9e7f5]">晴天</span>
        </div>
        <button id="btn-goals" type="button" title="每日訂單、里程碑與營收曲線 (G)"
          class="hud-panel relative flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold text-[#ffe8ad] transition hover:bg-[#3d3020]">
          ${ICONS.goals}
          <span class="hidden sm:inline">目標</span>
          <span class="rounded bg-black/30 px-1 py-0.5 text-[10px]">G</span>
          <span id="hud-goals-badge" class="hidden absolute -top-1.5 -right-1.5 min-w-[18px] rounded-full bg-[#d94d3b] px-1 text-center text-[10px] font-extrabold leading-[18px] text-white">0</span>
        </button>
        <button id="btn-mute" type="button" title="靜音 / 開啟音效 (M)"
          class="hud-panel flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[#f3e6ca] transition hover:bg-[#3d3020]">
          ${ICONS.soundOn}
        </button>
        <button id="btn-pause" type="button" title="暫停 (Esc)"
          class="hud-panel flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-[#f3e6ca] transition hover:bg-[#3d3020]">
          ${ICONS.pause}
        </button>
      </div>

      <!-- 準星與情境互動提示 -->
      <div id="hud-crosshair" class="hidden fixed inset-0 flex items-center justify-center">
        <div class="relative flex flex-col items-center">
          <div id="crosshair-ring" class="crosshair-ring h-3.5 w-3.5 rounded-full border-2 border-white/85 bg-white/25 shadow-[0_0_6px_rgba(0,0,0,0.65)]"></div>
          <div id="interact-prompt" class="hud-panel absolute top-6 hidden whitespace-nowrap rounded-lg px-3 py-1.5 text-center text-xs font-medium tracking-wide text-[#fff4d4]">
            <div class="flex items-center justify-center gap-1.5">
              <span id="interact-key" class="inline-block rounded bg-[#e8b447] px-1.5 py-0.5 text-[11px] font-bold text-[#201507]">E</span>
              <span id="interact-text">互動</span>
            </div>
            <div id="interact-sub" class="mt-0.5 hidden text-[10px] font-medium text-[#d8c49e]"></div>
          </div>
        </div>
      </div>

      <!-- 牧場圖形化物品欄（手 / 飼料 / 剪刀），選取格上方顯示浮動名稱 -->
      <div id="hud-ranch-hotbar" class="pointer-events-auto hidden fixed bottom-4 left-1/2 -translate-x-1/2 flex items-end gap-2"></div>

      <!-- 建造模式專用：家具分類與圖形欄（與牧場道具完全分離） -->
      <div id="hud-build-dock" class="pointer-events-auto hidden fixed bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
        <div id="hud-build-cats" class="hud-panel flex items-center gap-1 rounded-xl p-1"></div>
        <div id="hud-build-items" class="flex items-end gap-2"></div>
      </div>

      <!-- 睡覺跳過隔天淡出轉場 -->
      <div id="sleep-curtain" class="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center bg-[#0f1422] opacity-0 transition-opacity duration-500">
        <div id="sleep-title" class="text-3xl font-extrabold tracking-widest text-[#ffe8ad]">第 2 天</div>
        <div id="sleep-sub" class="mt-2 text-sm font-medium text-[#c8d4f0]">羊群在夜裡安心成長…</div>
      </div>

      <!-- 標題畫面 -->
      <div id="overlay-title" class="pointer-events-auto fixed inset-0 flex flex-col items-center justify-between px-6 py-10">
        <div class="flex flex-col items-center text-center">
          <svg viewBox="0 0 400 112" class="h-24 w-auto drop-shadow-[0_6px_18px_rgba(24,16,8,0.55)] sm:h-28" aria-label="Woolly Meadow">
            <rect x="4" y="8" width="392" height="96" rx="18" fill="rgba(42,31,20,0.78)" stroke="rgba(235,196,120,0.6)" stroke-width="2.5"/>
            <g transform="translate(26, 20)">
              <circle cx="34" cy="36" r="28" fill="#5b7c3b" stroke="#ecc26b" stroke-width="2.2"/>
              <circle cx="29" cy="37" r="11.5" fill="#fbf5e8"/>
              <circle cx="22" cy="34" r="6.5" fill="#fbf5e8"/>
              <circle cx="36" cy="31" r="6.5" fill="#fbf5e8"/>
              <circle cx="43" cy="36" r="7" fill="#3a332f"/>
              <circle cx="45.5" cy="34.5" r="1.6" fill="#fff5df"/>
              <path d="M23 47v6M33 47v6" stroke="#2d2622" stroke-width="3" stroke-linecap="round"/>
            </g>
            <text x="112" y="54" fill="#fff5dd" font-size="33" font-weight="800" letter-spacing="1.2" font-family="system-ui, sans-serif">Woolly Meadow</text>
            <text x="114" y="82" fill="#efd08c" font-size="16" font-weight="600" letter-spacing="3" font-family="Noto Sans TC, sans-serif">牧羊建屋 · 晝夜生活原型</text>
          </svg>
        </div>

        <div class="flex flex-col items-center gap-3 pb-2">
          <button id="btn-start" type="button"
            class="cta-amber cursor-pointer rounded-xl px-10 py-3.5 text-lg font-extrabold tracking-wider">
            開始遊戲
          </button>
          <p class="rounded-md bg-[rgba(26,20,14,0.72)] px-4 py-1.5 text-xs font-medium tracking-wide text-[#efe3c8]">
            WASD 移動 · 1-3 手/飼料/剪刀 · E 互動/雙店鋪 · Z 建造 · Alt 鎖定/自由滑鼠
          </p>
        </div>
      </div>

      <!-- 暫停視窗 -->
      <div id="overlay-pause" class="pointer-events-auto hidden fixed inset-0 flex items-center justify-center bg-black/45 p-4">
        <div class="wood-card w-full max-w-sm rounded-2xl p-6 text-center">
          <h2 class="text-2xl font-extrabold tracking-wide text-[#fff3d6]">遊戲暫停</h2>
          <p class="mt-1 text-xs text-[#cbb998]">隨時可繼續回到牧場</p>

          <div class="mt-5 flex flex-col gap-2.5">
            <button id="btn-resume" type="button" class="cta-amber w-full cursor-pointer rounded-xl py-2.5 text-sm font-extrabold tracking-wide">
              繼續遊戲
            </button>
            <button id="btn-pause-reset" type="button" class="btn-wood w-full cursor-pointer rounded-xl py-2 text-xs font-medium text-[#f2b5a7]">
              重置存檔資料
            </button>
          </div>

          <div class="mt-5 grid grid-cols-2 gap-1.5 rounded-xl bg-black/25 p-3 text-left text-[11px] text-[#d6c7aa]">
            <div><span class="font-bold text-[#f3cb72]">1 / 2 / 3</span> 手·飼料·剪刀</div>
            <div><span class="font-bold text-[#f3cb72]">E</span> 互動 / 放置 / 睡覺</div>
            <div><span class="font-bold text-[#f3cb72]">Z / X</span> 進退建造模式</div>
            <div><span class="font-bold text-[#f3cb72]">B</span> 家具建材店</div>
            <div><span class="font-bold text-[#f3cb72]">G</span> 目標與營收曲線</div>
            <div><span class="font-bold text-[#f3cb72]">Q</span> 收回家具</div>
          </div>
        </div>
      </div>

      <!-- 底部訊息提示 -->
      <div id="hud-toast" class="pointer-events-none fixed bottom-28 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg hud-panel px-4 py-2 text-sm font-semibold text-[#fff3d1]"></div>
    `;

    this.statsBar = this.root.querySelector('#hud-left-stack')!;
    this.houseBadge = this.root.querySelector('#hud-house-badge')!;
    this.houseBadgeText = this.root.querySelector('#hud-house-text')!;
    this.topRightBar = this.root.querySelector('#hud-actions')!;
    this.buildToggleWrap = this.root.querySelector('#hud-build-toggle')!;
    this.enterBuildBtn = this.root.querySelector('#btn-enter-build')!;
    this.buildActiveActions = this.root.querySelector('#build-active-actions')!;
    this.removeModeBtn = this.root.querySelector('#btn-toggle-remove')!;
    this.ranchHotbar = this.root.querySelector('#hud-ranch-hotbar')!;
    this.buildDock = this.root.querySelector('#hud-build-dock')!;
    this.buildCatTabs = this.root.querySelector('#hud-build-cats')!;
    this.buildItemSlots = this.root.querySelector('#hud-build-items')!;

    this.clockIcon = this.root.querySelector('#hud-clock-icon')!;
    this.clockText = this.root.querySelector('#hud-clock-text')!;
    this.weatherBadge = this.root.querySelector('#hud-weather-badge')!;
    this.goalsBtn = this.root.querySelector('#btn-goals')!;
    this.goalsBadge = this.root.querySelector('#hud-goals-badge')!;
    this.coinVal = this.root.querySelector('#hud-coins')!;
    this.woolVal = this.root.querySelector('#hud-wool')!;
    this.woolRareWrap = this.root.querySelector('#hud-wool-rare')!;
    this.feedVal = this.root.querySelector('#hud-feed')!;
    this.sheepVal = this.root.querySelector('#hud-sheep')!;
    this.muteBtn = this.root.querySelector('#btn-mute')!;

    this.crosshairWrap = this.root.querySelector('#hud-crosshair')!;
    this.crosshairRing = this.root.querySelector('#crosshair-ring')!;
    this.interactPrompt = this.root.querySelector('#interact-prompt')!;
    this.interactKey = this.root.querySelector('#interact-key')!;
    this.interactText = this.root.querySelector('#interact-text')!;
    this.interactSub = this.root.querySelector('#interact-sub')!;

    this.sleepCurtain = this.root.querySelector('#sleep-curtain')!;
    this.sleepTitle = this.root.querySelector('#sleep-title')!;
    this.sleepSub = this.root.querySelector('#sleep-sub')!;

    this.titleOverlay = this.root.querySelector('#overlay-title')!;
    this.pauseOverlay = this.root.querySelector('#overlay-pause')!;
    this.pauseResetBtn = this.root.querySelector('#btn-pause-reset')!;
    this.toastContainer = this.root.querySelector('#hud-toast')!;

    this.root.querySelector('#btn-start')!.addEventListener('click', () => this.callbacks.onStart());
    this.root.querySelector('#btn-resume')!.addEventListener('click', () => this.callbacks.onResume());
    this.goalsBtn.addEventListener('click', () => this.callbacks.onOpenGoals());
    this.muteBtn.addEventListener('click', () => this.callbacks.onToggleMute());
    this.root.querySelector('#btn-pause')!.addEventListener('click', () => this.callbacks.onPauseClick());
    this.enterBuildBtn.addEventListener('click', () => this.callbacks.onEnterBuildMode());
    this.removeModeBtn.addEventListener('click', () => this.callbacks.onToggleRemoveMode());
    this.root.querySelector('#btn-exit-build')!.addEventListener('click', () => this.callbacks.onExitBuildMode());
    this.root.querySelector('#btn-open-build-shop')!.addEventListener('click', () => this.callbacks.onOpenBuildShop());

    this.pauseResetBtn.addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        this.pauseResetBtn.textContent = '再點一次確認重置所有資料';
        this.pauseResetBtn.classList.add('border-[#e0715b]');
        window.clearTimeout(this.resetTimer);
        this.resetTimer = window.setTimeout(() => this.disarmReset(), 3500);
        return;
      }
      this.disarmReset();
      this.callbacks.onResetSave();
    });
  }

  private disarmReset(): void {
    this.resetArmed = false;
    window.clearTimeout(this.resetTimer);
    this.pauseResetBtn.textContent = '重置存檔資料';
    this.pauseResetBtn.classList.remove('border-[#e0715b]');
  }

  updateStats(data: SaveData): void {
    this.latestSave = data;
    this.coinVal.textContent = String(data.coins);
    this.woolVal.textContent = String(data.wool);
    const chips: string[] = [];
    if (data.woolInventory.golden > 0) {
      chips.push(`<span class="inline-flex items-center gap-0.5 text-[#f5cc60]"><span class="inline-block h-2 w-2 rounded-full bg-[#f5cc60]"></span>${data.woolInventory.golden}</span>`);
    }
    if (data.woolInventory.pink > 0) {
      chips.push(`<span class="inline-flex items-center gap-0.5 text-[#f2b1c4]"><span class="inline-block h-2 w-2 rounded-full bg-[#f2b1c4]"></span>${data.woolInventory.pink}</span>`);
    }
    if (chips.length > 0) {
      this.woolRareWrap.innerHTML = chips.join('');
      this.woolRareWrap.classList.remove('hidden');
      this.woolRareWrap.classList.add('inline-flex');
    } else {
      this.woolRareWrap.innerHTML = '';
      this.woolRareWrap.classList.add('hidden');
      this.woolRareWrap.classList.remove('inline-flex');
    }
    this.feedVal.textContent = String(data.feed);
    this.sheepVal.textContent = String(data.sheep);
    this.renderRanchHotbar();
    this.renderBuildDock();
  }

  setRanchTool(tool: RanchTool): void {
    this.currentRanchTool = tool;
    this.renderRanchHotbar();
  }

  setBuildState(
    insideHouse: boolean,
    buildMode: boolean,
    removeMode: boolean,
    category: BuildCategoryTab,
    furniture: Exclude<FurnitureType, 'bed'>,
    tierCfg: HouseTierConfig,
    placedCount: number,
  ): void {
    this.isBuildMode = buildMode;
    this.isRemoveMode = removeMode;
    this.currentBuildCategory = category;
    this.currentBuildFurniture = furniture;

    this.houseBadge.classList.toggle('hidden', !insideHouse);
    if (insideHouse) {
      this.houseBadgeText.textContent = `${tierCfg.label} · 參考格線 ${tierCfg.gridCols}×${tierCfg.gridRows} (${tierCfg.displayPing} 坪) · 已放 ${placedCount} 件`;
    }

    // 自由放置於屋內或戶外，因此 Z/X 建造按鈕常駐顯示
    this.buildToggleWrap.classList.remove('hidden');
    this.enterBuildBtn.classList.toggle('hidden', buildMode);
    this.buildActiveActions.classList.toggle('hidden', !buildMode);

    const labelEl = this.removeModeBtn.querySelector('#btn-toggle-remove-label');
    if (removeMode) {
      this.removeModeBtn.classList.add('bg-[#b84437]', 'text-[#fff4f0]', 'border-[#ff9d8f]');
      if (labelEl) labelEl.textContent = '收回中（按 Q 擺放）';
    } else {
      this.removeModeBtn.classList.remove('bg-[#b84437]', 'text-[#fff4f0]', 'border-[#ff9d8f]');
      if (labelEl) labelEl.textContent = '收回模式';
    }

    this.renderBuildDock();
    this.syncBottomBars();
  }

  private renderRanchHotbar(): void {
    const feedCount = this.latestSave?.feed ?? 0;
    const slots: { id: RanchTool; key: string; name: string; icon: string; badge?: string }[] = [
      { id: 'hand', key: '1', name: '互動之手', icon: SLOT_ICONS.hand },
      { id: 'feed', key: '2', name: '牧場飼料', icon: SLOT_ICONS.feed, badge: `×${feedCount}` },
      { id: 'shears', key: '3', name: '剪毛剪刀', icon: SLOT_ICONS.shears },
    ];

    this.ranchHotbar.innerHTML = slots
      .map((s) => {
        const active = s.id === this.currentRanchTool;
        const borderCls = active
          ? 'border-[#ffd56a] bg-[#3f3120]/95 shadow-[0_0_0_2px_rgba(255,213,106,0.28)] scale-105'
          : 'border-[#e5c27b]/25 bg-[#221b13]/85 hover:bg-[#33281b]/90';
        return `
          <div class="relative flex flex-col items-center">
            ${
              active
                ? `<div class="hud-panel mb-1.5 whitespace-nowrap rounded-md px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-[#ffe8a6]">${s.name}</div>`
                : `<div class="mb-1.5 h-[22px]"></div>`
            }
            <button data-ranch-slot="${s.id}" type="button" title="${s.name}"
              class="relative flex h-14 w-14 cursor-pointer items-center justify-center rounded-xl border-2 transition ${borderCls}">
              <span class="absolute top-1 left-1.5 text-[10px] font-bold text-[#ffd56a]">${s.key}</span>
              ${s.icon}
              ${
                s.badge
                  ? `<span class="absolute right-1 bottom-0.5 text-[10px] font-extrabold tabular-nums text-[#f7e2a8]">${s.badge}</span>`
                  : ''
              }
            </button>
          </div>
        `;
      })
      .join('');

    this.ranchHotbar
      .querySelectorAll<HTMLButtonElement>('button[data-ranch-slot]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onSelectRanchTool(btn.dataset.ranchSlot as RanchTool);
        });
      });
  }

  private renderBuildDock(): void {
    // 分類頁籤：收納 / 照明 / 桌椅 / 農場裝飾 + 收回模式按鈕
    const catButtons = FURNITURE_CATEGORIES.map((cat) => {
      const active = !this.isRemoveMode && cat.id === this.currentBuildCategory;
      const cls = active
        ? 'bg-[#e6b348] text-[#201507] font-extrabold'
        : 'text-[#d8c7a7] hover:bg-white/10 font-semibold';
      return `<button data-build-cat="${cat.id}" type="button" class="cursor-pointer rounded-lg px-3 py-1 text-xs transition ${cls}">${cat.label}</button>`;
    }).join('');
    const removeCls = this.isRemoveMode
      ? 'bg-[#d95345] text-[#fff6f2] font-extrabold'
      : 'text-[#ffb5a8] hover:bg-[#d95345]/25 font-semibold';
    this.buildCatTabs.innerHTML = `${catButtons}<span class="mx-0.5 h-4 w-px bg-[#e5c27b]/25"></span><button data-build-remove="1" type="button" class="cursor-pointer rounded-lg px-3 py-1 text-xs transition ${removeCls}">收回</button>`;

    this.buildCatTabs
      .querySelectorAll<HTMLButtonElement>('button[data-build-cat]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onSelectBuildCategory(btn.dataset.buildCat as BuildCategoryTab);
        });
      });
    this.buildCatTabs
      .querySelector('button[data-build-remove]')
      ?.addEventListener('click', () => {
        this.callbacks.onToggleRemoveMode();
      });

    // 該分類底下的家具圖形槽
    const inv = this.latestSave?.furnitureInventory ?? {
      crate: 0,
      haybale: 0,
      lamp: 0,
      postlamp: 0,
      chair: 0,
      table: 0,
      fence: 0,
      trough: 0,
      woolbasket: 0,
      flowerbox: 0,
    };
    const items = (Object.values(ECONOMY_CONFIG.furniture) as (typeof ECONOMY_CONFIG.furniture)[FurnitureType][])
      .filter((item) => item.buyable && item.category === this.currentBuildCategory) as {
      id: Exclude<FurnitureType, 'bed'>;
      name: string;
    }[];

    this.buildItemSlots.innerHTML = this.isRemoveMode
      ? `<div class="hud-panel rounded-xl border border-[#ff9d8f]/40 bg-[#401d19]/90 px-4 py-2 text-xs font-bold text-[#ffdcd6]">收回模式：準星對準已放置家具，按 <span class="rounded bg-[#d95345] px-1.5 py-0.5 text-[10px] text-white">E</span> 或左鍵收回至背包（<span class="text-[#ffd56a]">Q</span> 返回擺放）</div>`
      : items
          .map((item, idx) => {
            const active = item.id === this.currentBuildFurniture;
            const owned = inv[item.id];
            const borderCls = active
              ? 'border-[#ffd56a] bg-[#3f3120]/95 shadow-[0_0_0_2px_rgba(255,213,106,0.28)] scale-105'
              : 'border-[#e5c27b]/25 bg-[#221b13]/85 hover:bg-[#33281b]/90';
            return `
              <div class="relative flex flex-col items-center">
                ${
                  active
                    ? `<div class="hud-panel mb-1.5 whitespace-nowrap rounded-md px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-[#ffe8a6]">${item.name}（庫存 ×${owned}）</div>`
                    : `<div class="mb-1.5 h-[22px]"></div>`
                }
                <button data-build-item="${item.id}" type="button" title="${item.name}"
                  class="relative flex h-14 w-14 cursor-pointer items-center justify-center rounded-xl border-2 transition ${borderCls}">
                  <span class="absolute top-1 left-1.5 text-[10px] font-bold text-[#ffd56a]">${idx + 1}</span>
                  ${SLOT_ICONS[item.id]}
                  <span class="absolute right-1 bottom-0.5 text-[10px] font-extrabold tabular-nums text-[#f7e2a8]">×${owned}</span>
                </button>
              </div>
            `;
          })
          .join('');

    this.buildItemSlots
      .querySelectorAll<HTMLButtonElement>('button[data-build-item]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onSelectBuildFurniture(btn.dataset.buildItem as Exclude<FurnitureType, 'bed'>);
        });
      });
  }

  private currentMode: GameMode = 'title';

  private syncBottomBars(): void {
    const playing = this.currentMode === 'playing';
    this.ranchHotbar.classList.toggle('hidden', !playing || this.isBuildMode);
    this.buildDock.classList.toggle('hidden', !playing || !this.isBuildMode);
  }

  setClaimableGoalsCount(count: number): void {
    if (count > 0) {
      this.goalsBadge.textContent = String(count);
      this.goalsBadge.classList.remove('hidden');
    } else {
      this.goalsBadge.classList.add('hidden');
    }
  }

  updateClock(day: number, timeOfDay: number, weather: WeatherType = 'sunny'): void {
    const totalMinutes = Math.floor((((timeOfDay % 1) + 1) % 1) * 1440);
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const mm = String((Math.floor(totalMinutes / 5) * 5) % 60).padStart(2, '0');
    const phase: 'day' | 'dusk' | 'night' =
      timeOfDay >= 0.25 && timeOfDay < 0.7
        ? 'day'
        : (timeOfDay >= 0.7 && timeOfDay < 0.82) || (timeOfDay >= 0.19 && timeOfDay < 0.25)
          ? 'dusk'
          : 'night';
    const label = phase === 'day' ? '白天' : phase === 'dusk' ? '黃昏' : '夜晚';
    this.clockText.textContent = `第 ${day} 天 · ${hh}:${mm} ${label}`;
    if (phase !== this.lastPhase) {
      this.lastPhase = phase;
      this.clockIcon.innerHTML =
        phase === 'day' ? ICONS.sun : phase === 'dusk' ? ICONS.dusk : ICONS.moon;
    }
    const wIcon = weather === 'rainy' ? ICONS.rain : weather === 'cloudy' ? ICONS.cloud : '';
    this.weatherBadge.innerHTML = `${wIcon}<span>${WEATHER_META[weather].label}</span>`;
  }

  setSleepTransition(visible: boolean, nextDay?: number, summaryText?: string): void {
    if (visible && nextDay !== undefined) {
      this.sleepTitle.textContent = `第 ${nextDay} 天 · 清晨`;
      this.sleepSub.textContent = summaryText ?? '羊群在夜裡安心成長…';
    }
    this.sleepCurtain.style.opacity = visible ? '1' : '0';
  }

  setMode(mode: GameMode): void {
    this.currentMode = mode;
    const showHud = mode !== 'title';
    this.statsBar.classList.toggle('hidden', !showHud);
    this.topRightBar.classList.toggle('hidden', !showHud);
    this.crosshairWrap.classList.toggle('hidden', mode !== 'playing');
    this.titleOverlay.classList.toggle('hidden', mode !== 'title');
    this.pauseOverlay.classList.toggle('hidden', mode !== 'paused');
    this.syncBottomBars();
    if (mode !== 'paused') this.disarmReset();
  }

  setMuted(muted: boolean): void {
    this.muteBtn.innerHTML = muted ? ICONS.soundOff : ICONS.soundOn;
    this.muteBtn.title = muted ? '開啟音效 (M)' : '靜音 (M)';
  }

  setPrompt(prompt: CrosshairPrompt | null): void {
    if (!prompt) {
      this.interactPrompt.classList.add('hidden');
      this.crosshairRing.style.transform = 'scale(1)';
      this.crosshairRing.style.borderColor = 'rgba(255,255,255,0.85)';
      this.crosshairRing.style.backgroundColor = 'rgba(255,255,255,0.22)';
      return;
    }

    const valid = prompt.valid !== false;
    this.interactPrompt.classList.remove('hidden');
    this.interactKey.textContent = prompt.key;
    this.interactText.textContent = prompt.label;
    if (prompt.subHint) {
      this.interactSub.textContent = prompt.subHint;
      this.interactSub.classList.remove('hidden');
    } else {
      this.interactSub.classList.add('hidden');
    }

    this.crosshairRing.style.transform = 'scale(1.5)';
    this.crosshairRing.style.borderColor = valid ? '#ffd56a' : '#f2786a';
    this.crosshairRing.style.backgroundColor = valid
      ? 'rgba(255,213,106,0.34)'
      : 'rgba(242,120,106,0.32)';
  }

  showToast(message: string, durationMs = 2200): void {
    window.clearTimeout(this.toastTimer);
    this.toastContainer.textContent = message;
    this.toastContainer.classList.remove('hidden', 'toast-enter');
    void this.toastContainer.offsetWidth;
    this.toastContainer.classList.add('toast-enter');
    this.toastTimer = window.setTimeout(() => {
      this.toastContainer.classList.add('hidden');
    }, durationMs);
  }

  dispose(): void {
    window.clearTimeout(this.toastTimer);
    window.clearTimeout(this.resetTimer);
    this.root.innerHTML = '';
  }
}
