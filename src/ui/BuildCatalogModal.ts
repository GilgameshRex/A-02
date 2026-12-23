import {
  ECONOMY_CONFIG,
  FURNITURE_CATEGORIES,
  type FurnitureCategory,
  type FurnitureType,
  type SaveData,
} from '../config/economyConfig';
import {
  getHouseTierConfig,
  getNextHouseTierConfig,
} from '../config/houseTiers';

export type BuildShopTab = Exclude<FurnitureCategory, 'sleep'> | 'expansion';

export interface BuildCatalogCallbacks {
  onBuyFurniture: (type: Exclude<FurnitureType, 'bed'>) => void;
  onSelectFurnitureToPlace: (type: Exclude<FurnitureType, 'bed'>) => void;
  onUpgradeHouse: () => void;
  onClose: () => void;
}

const ITEM_SVGS: Record<Exclude<FurnitureType, 'bed'>, string> = {
  crate: `<svg viewBox="0 0 32 32" class="h-8 w-8" fill="none"><rect x="5" y="6" width="22" height="20" rx="2" fill="#ba864b" stroke="#684320" stroke-width="2"/><path d="M5 12h22M5 20h22M9 6l14 20" stroke="#684320" stroke-width="2"/></svg>`,
  haybale: `<svg viewBox="0 0 32 32" class="h-8 w-8" fill="none"><rect x="4" y="10" width="24" height="14" rx="2" fill="#deb74c" stroke="#8a641b" stroke-width="2"/><path d="M11 10v14M21 10v14" stroke="#8f5f29" stroke-width="2.2"/><path d="M6 15h20M6 19h20" stroke="#f6dd83" stroke-width="1.2" opacity="0.7"/></svg>`,
  lamp: `<svg viewBox="0 0 32 32" class="h-8 w-8" fill="none"><path d="M11 6h10l3 9H8l3-9Z" fill="#ffdf94" stroke="#8a6220" stroke-width="1.8"/><path d="M16 15v11M11 26h10" stroke="#453b31" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  postlamp: `<svg viewBox="0 0 32 32" class="h-8 w-8" fill="none"><path d="M10 27V7h12v4" stroke="#6a4420" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="19" y="11" width="6" height="7" rx="1" fill="#ffe194" stroke="#3d352e" stroke-width="1.6"/><path d="M6 27h8" stroke="#4e3116" stroke-width="2.8" stroke-linecap="round"/></svg>`,
  chair: `<svg viewBox="0 0 32 32" class="h-8 w-8" fill="none"><rect x="9" y="6" width="14" height="10" rx="1.5" fill="#a87442" stroke="#5d3a1a" stroke-width="2"/><path d="M7 18h18v3H7z" fill="#b98552" stroke="#5d3a1a" stroke-width="1.8"/><path d="M9 21v6M23 21v6" stroke="#5d3a1a" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  table: `<svg viewBox="0 0 32 32" class="h-8 w-8" fill="none"><rect x="3" y="11" width="26" height="4.5" rx="1.2" fill="#ba864b" stroke="#613f22" stroke-width="2"/><path d="M7 15.5V25M25 15.5V25M7 20.5h18" stroke="#613f22" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  fence: `<svg viewBox="0 0 32 32" class="h-8 w-8" fill="none"><rect x="4" y="7" width="4.5" height="19" rx="1" fill="#7a512a"/><rect x="23.5" y="7" width="4.5" height="19" rx="1" fill="#7a512a"/><rect x="3" y="12" width="26" height="3.2" rx="1" fill="#c2935c" stroke="#613f22" stroke-width="1.2"/><rect x="3" y="19" width="26" height="3.2" rx="1" fill="#c2935c" stroke="#613f22" stroke-width="1.2"/></svg>`,
  trough: `<svg viewBox="0 0 32 32" class="h-8 w-8" fill="none"><path d="M5 13h22l-2 9H7l-2-9Z" fill="#ba864b" stroke="#613f22" stroke-width="2"/><path d="M7 13h18c-1.5-3.2-16.5-3.2-18 0Z" fill="#e9c153" stroke="#996d1b" stroke-width="1.4"/><path d="M9 22v4M23 22v4" stroke="#613f22" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  woolbasket: `<svg viewBox="0 0 32 32" class="h-8 w-8" fill="none"><circle cx="12" cy="12" r="4.2" fill="#fbf5e8" stroke="#c7b698" stroke-width="1.2"/><circle cx="19.5" cy="11.5" r="4" fill="#f5cc60" stroke="#b5891d" stroke-width="1.2"/><circle cx="15.8" cy="14" r="3.6" fill="#fffaf0"/><path d="M5 15h22l-2.6 11H7.6L5 15Z" fill="#bd8b52" stroke="#6e4720" stroke-width="2" stroke-linejoin="round"/><path d="M4.5 15h23" stroke="#5d3917" stroke-width="2.6" stroke-linecap="round"/><path d="M7 20.5h18" stroke="#855a2c" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  flowerbox: `<svg viewBox="0 0 32 32" class="h-8 w-8" fill="none"><rect x="4" y="17" width="24" height="9" rx="1.5" fill="#ba864b" stroke="#684320" stroke-width="2"/><circle cx="10" cy="11" r="4" fill="#f4c430"/><circle cx="10" cy="11" r="1.6" fill="#5c3618"/><circle cx="22" cy="11" r="4" fill="#f4c430"/><circle cx="22" cy="11" r="1.6" fill="#5c3618"/><circle cx="16" cy="13" r="3" fill="#faf6eb"/><path d="M7 17c1-3 3-3 5 0M14 17c1-3 3-3 4 0M20 17c1-3 3-3 5 0" stroke="#4d843c" stroke-width="2" stroke-linecap="round"/></svg>`,
};

/**
 * 小屋擴建與家具分類商店面板（僅於屋內建造模式中開啟，與牧場售貨商店完全分離）。
 */
export class BuildCatalogModal {
  private readonly root: HTMLElement;
  private readonly callbacks: BuildCatalogCallbacks;

  private backdrop!: HTMLElement;
  private coinText!: HTMLElement;
  private tabBar!: HTMLElement;
  private contentArea!: HTMLElement;

  private activeTab: BuildShopTab = 'storage';
  private isOpenState = false;
  private latestData: SaveData | null = null;

  constructor(root: HTMLElement, callbacks: BuildCatalogCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.renderShell();
  }

  private renderShell(): void {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
      <div id="build-shop-backdrop" class="pointer-events-auto hidden fixed inset-0 flex items-center justify-center bg-black/52 p-4">
        <div class="wood-card flex max-h-[88vh] w-full max-w-lg flex-col rounded-2xl p-5 sm:p-6">
          <div class="flex items-start justify-between gap-3 border-b border-[#e5c27b]/25 pb-3">
            <div>
              <h2 class="text-xl font-extrabold tracking-wide text-[#fff3d6]">家具建材店 · 小屋擴建</h2>
              <p class="mt-0.5 text-xs text-[#ccb998]">可自由放置於屋內或戶外，碰撞箱自動防止重疊</p>
            </div>
            <div class="flex items-center gap-2">
              <div class="rounded-lg bg-black/30 px-2.5 py-1 text-xs font-extrabold tabular-nums text-[#ffd873]">
                <span id="build-shop-coins">0</span> 金幣
              </div>
              <button id="build-shop-close-x" type="button" aria-label="關閉"
                class="btn-wood h-8 w-8 cursor-pointer rounded-lg text-sm font-bold leading-none">
                ✕
              </button>
            </div>
          </div>

          <!-- 分類頁籤：收納 / 照明 / 桌椅 / 小屋擴建 -->
          <div id="build-shop-tabs" class="mt-3.5 flex flex-wrap gap-1.5 border-b border-[#e5c27b]/15 pb-3"></div>

          <!-- 動態分類內容 -->
          <div id="build-shop-content" class="mt-4 overflow-y-auto"></div>

          <div class="mt-4 flex justify-end border-t border-[#e5c27b]/20 pt-3">
            <button id="build-shop-close-btn" type="button" class="btn-wood cursor-pointer rounded-xl px-5 py-2 text-xs font-bold">
              返回建造模式 (B / Esc)
            </button>
          </div>
        </div>
      </div>
    `;
    this.root.appendChild(wrapper.firstElementChild!);

    this.backdrop = this.root.querySelector('#build-shop-backdrop')!;
    this.coinText = this.root.querySelector('#build-shop-coins')!;
    this.tabBar = this.root.querySelector('#build-shop-tabs')!;
    this.contentArea = this.root.querySelector('#build-shop-content')!;

    this.root.querySelector('#build-shop-close-x')!.addEventListener('click', () => this.callbacks.onClose());
    this.root.querySelector('#build-shop-close-btn')!.addEventListener('click', () => this.callbacks.onClose());
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.callbacks.onClose();
    });
  }

  isOpen(): boolean {
    return this.isOpenState;
  }

  open(data: SaveData, initialTab?: BuildShopTab): void {
    this.isOpenState = true;
    if (initialTab) this.activeTab = initialTab;
    this.update(data);
    this.backdrop.classList.remove('hidden');
  }

  close(): void {
    this.isOpenState = false;
    this.backdrop.classList.add('hidden');
  }

  update(data: SaveData): void {
    this.latestData = data;
    this.coinText.textContent = String(data.coins);
    this.renderTabs();
    this.renderContent(data);
  }

  private renderTabs(): void {
    const tabs: { id: BuildShopTab; label: string }[] = [
      ...FURNITURE_CATEGORIES,
      { id: 'expansion', label: '小屋擴建' },
    ];
    this.tabBar.innerHTML = tabs
      .map((t) => {
        const active = t.id === this.activeTab;
        const cls = active
          ? 'bg-[#e6b348] text-[#201507] font-extrabold'
          : 'bg-black/25 text-[#d8c7a7] hover:bg-white/10 font-semibold';
        return `<button data-tab="${t.id}" type="button" class="cursor-pointer rounded-lg px-3.5 py-1.5 text-xs transition ${cls}">${t.label}</button>`;
      })
      .join('');

    this.tabBar.querySelectorAll<HTMLButtonElement>('button[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as BuildShopTab;
        if (this.latestData) this.update(this.latestData);
      });
    });
  }

  private renderContent(data: SaveData): void {
    if (this.activeTab === 'expansion') {
      const tier = getHouseTierConfig(data.houseTier);
      const next = getNextHouseTierConfig(data.houseTier);
      this.contentArea.innerHTML = `
        <div class="space-y-3">
          <div class="rounded-xl border border-[#e5c27b]/30 bg-black/25 p-4">
            <div class="text-xs font-bold tracking-wide text-[#ffd873]">目前小屋規格</div>
            <div class="mt-1 text-lg font-extrabold text-[#fff4d8]">${tier.label}</div>
            <div class="mt-1 text-xs text-[#d6c5a5]">
              實體尺寸：${tier.houseWidth} × ${tier.houseDepth}m（${tier.gridCols}×${tier.gridRows} 格 · ${tier.displayPing} 坪） · 已擺放 ${data.placedFurniture.length} 件
            </div>
            <div class="mt-1 text-[11px] text-[#baa785]">${tier.description}</div>
          </div>

          <div class="flex items-center justify-between gap-3 rounded-xl border border-[#e5c27b]/25 bg-[#3a2c1c]/65 p-4">
            <div>
              <div class="text-sm font-bold text-[#fff3d6]">
                ${next ? `升級至 ${next.label}` : '已達目前最大階級'}
              </div>
              <div class="mt-0.5 text-xs text-[#d5c3a3]">
                ${next ? `木屋牆體與地板將實際擴大為 ${next.houseWidth}×${next.houseDepth}m（${next.displayPing} 坪）` : '已開啟所有最大莊園空間'}
              </div>
            </div>
            <button id="build-upgrade-btn" type="button"
              ${!next || data.coins < next.upgradeCost ? 'disabled' : ''}
              class="cta-amber cursor-pointer whitespace-nowrap rounded-xl px-4 py-2 text-xs font-extrabold tabular-nums">
              ${next ? `擴建 ${next.upgradeCost} 金幣` : '已滿階級'}
            </button>
          </div>
        </div>
      `;
      const btn = this.contentArea.querySelector('#build-upgrade-btn');
      if (btn) {
        btn.addEventListener('click', () => this.callbacks.onUpgradeHouse());
      }
      return;
    }

    const items = (Object.values(ECONOMY_CONFIG.furniture) as typeof ECONOMY_CONFIG.furniture[FurnitureType][])
      .filter((item) => item.buyable && item.category === this.activeTab) as {
      id: Exclude<FurnitureType, 'bed'>;
      name: string;
      cost: number;
      description: string;
    }[];

    this.contentArea.innerHTML = `
      <div class="space-y-2.5">
        ${items
          .map((item) => {
            const owned = data.furnitureInventory[item.id];
            const canBuy = data.coins >= item.cost;
            return `
              <div class="flex items-center justify-between gap-3 rounded-xl border border-[#e5c27b]/22 bg-black/22 p-3.5">
                <div class="flex items-center gap-3">
                  <div class="flex h-12 w-12 items-center justify-center rounded-xl border border-[#e5c27b]/25 bg-[#2e2318]">
                    ${ITEM_SVGS[item.id]}
                  </div>
                  <div>
                    <div class="text-sm font-bold text-[#fff4dd]">${item.name} <span class="ml-1 text-xs font-semibold text-[#f2ca7d]">(庫存 ×${owned})</span></div>
                    <div class="text-xs text-[#ccb998]">${item.description}</div>
                  </div>
                </div>
                <div class="flex shrink-0 items-center gap-2">
                  <button data-place="${item.id}" type="button" ${owned <= 0 ? 'disabled' : ''}
                    class="btn-wood cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold">
                    擺放
                  </button>
                  <button data-buy="${item.id}" type="button" ${!canBuy ? 'disabled' : ''}
                    class="cta-amber cursor-pointer rounded-lg px-3 py-1.5 text-xs font-extrabold tabular-nums">
                    ${item.cost} 金幣
                  </button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    this.contentArea.querySelectorAll<HTMLButtonElement>('button[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onBuyFurniture(btn.dataset.buy as Exclude<FurnitureType, 'bed'>);
      });
    });
    this.contentArea.querySelectorAll<HTMLButtonElement>('button[data-place]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSelectFurnitureToPlace(btn.dataset.place as Exclude<FurnitureType, 'bed'>);
      });
    });
  }

  dispose(): void {
    this.backdrop.remove();
  }
}
