import {
  calcWoolInventoryValue,
  ECONOMY_CONFIG,
  SHEEP_VARIANTS,
  type SaveData,
} from '../config/economyConfig';
import { getNextPastureTierConfig, getPastureTierConfig } from '../config/pastureTiers';

export interface ShopCallbacks {
  onSellOneWool: () => void;
  onSellAllWool: () => void;
  onBuyFeed: () => void;
  onBuySheep: () => void;
  onUpgradePasture: () => void;
  onResetSave: () => void;
  onClose: () => void;
}

/**
 * 牧場商店面板（專職畜牧交易：賣羊毛、買飼料、買綿羊；已與小屋擴建與家具完全分離）。
 */
export class ShopModal {
  private readonly root: HTMLElement;
  private readonly callbacks: ShopCallbacks;

  private backdrop!: HTMLElement;
  private coinText!: HTMLElement;
  private woolText!: HTMLElement;
  private woolBreakdown!: HTMLElement;
  private feedText!: HTMLElement;
  private sheepText!: HTMLElement;
  private sellOneBtn!: HTMLButtonElement;
  private sellAllBtn!: HTMLButtonElement;
  private buyFeedBtn!: HTMLButtonElement;
  private buySheepBtn!: HTMLButtonElement;
  private buySheepSub!: HTMLElement;
  private pastureUpgradeTitle!: HTMLElement;
  private pastureUpgradeSub!: HTMLElement;
  private pastureUpgradeBtn!: HTMLButtonElement;
  private resetBtn!: HTMLButtonElement;

  private isOpenState = false;
  private resetArmed = false;
  private resetTimer = 0;

  constructor(root: HTMLElement, callbacks: ShopCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.render();
  }

  private render(): void {
    const cfg = ECONOMY_CONFIG;
    this.root.innerHTML = `
      <div id="shop-backdrop" class="pointer-events-auto hidden fixed inset-0 flex items-center justify-center bg-black/52 p-4">
        <div class="wood-card w-full max-w-md rounded-2xl p-5 sm:p-6">
          <div class="flex items-start justify-between gap-3 border-b border-[#e5c27b]/25 pb-3">
            <div>
              <h2 class="text-xl font-extrabold tracking-wide text-[#fff3d6]">牧場售貨商店</h2>
              <p class="mt-0.5 text-xs text-[#ccb998]">專賣牧場物資：出售羊毛、購買飼料與增添綿羊</p>
            </div>
            <button id="shop-close-x" type="button" aria-label="關閉商店"
              class="btn-wood h-8 w-8 cursor-pointer rounded-lg text-sm font-bold leading-none">
              ✕
            </button>
          </div>

          <div class="mt-3.5 grid grid-cols-4 gap-2 text-center">
            <div class="rounded-xl bg-black/25 px-2 py-2">
              <div class="text-[11px] text-[#cdbba0]">金幣</div>
              <div id="shop-coins" class="mt-0.5 text-base font-extrabold tabular-nums text-[#ffd873]">0</div>
            </div>
            <div class="rounded-xl bg-black/25 px-2 py-2">
              <div class="text-[11px] text-[#cdbba0]">羊毛</div>
              <div id="shop-wool" class="mt-0.5 text-base font-extrabold tabular-nums text-[#fff6e4]">0</div>
            </div>
            <div class="rounded-xl bg-black/25 px-2 py-2">
              <div class="text-[11px] text-[#cdbba0]">飼料</div>
              <div id="shop-feed" class="mt-0.5 text-base font-extrabold tabular-nums text-[#f2ca7d]">0</div>
            </div>
            <div class="rounded-xl bg-black/25 px-2 py-2">
              <div class="text-[11px] text-[#cdbba0]">綿羊</div>
              <div id="shop-sheep" class="mt-0.5 text-base font-extrabold tabular-nums text-[#d8eaaf]">0/${cfg.maxSheep}</div>
            </div>
          </div>

          <div class="mt-4 space-y-2.5">
            <div class="flex items-center justify-between gap-3 rounded-xl border border-[#e5c27b]/20 bg-black/20 px-3.5 py-3">
              <div>
                <div class="text-sm font-bold text-[#fff4dd]">賣出羊毛</div>
                <div class="text-[11px] text-[#ccb998]">白 18 · 金 36 · 櫻粉 55 金幣</div>
                <div id="shop-wool-breakdown" class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]"></div>
              </div>
              <div class="flex shrink-0 items-center gap-2">
                <button id="btn-sell-one" type="button" class="btn-wood cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold">賣 1 顆</button>
                <button id="btn-sell-all" type="button" class="cta-amber cursor-pointer rounded-lg px-3 py-1.5 text-xs font-extrabold">全賣</button>
              </div>
            </div>

            <div class="flex items-center justify-between gap-3 rounded-xl border border-[#e5c27b]/20 bg-black/20 px-3.5 py-3">
              <div>
                <div class="text-sm font-bold text-[#fff4dd]">購買飼料 ×${cfg.feedBundleAmount}</div>
                <div class="text-xs text-[#ccb998]">切換至飼料格按 E 餵食羊隻</div>
              </div>
              <button id="btn-buy-feed" type="button" class="cta-amber cursor-pointer whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-extrabold tabular-nums">
                ${cfg.feedBundleCost} 金幣
              </button>
            </div>

            <div class="flex items-center justify-between gap-3 rounded-xl border border-[#e5c27b]/20 bg-black/20 px-3.5 py-3">
              <div>
                <div class="text-sm font-bold text-[#fff4dd]">購買綿羊 ×1</div>
                <div id="shop-buy-sheep-sub" class="text-xs text-[#ccb998]">有機會獲得稀有金毛/櫻粉羊</div>
              </div>
              <button id="btn-buy-sheep" type="button" class="cta-amber cursor-pointer whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-extrabold tabular-nums">
                ${cfg.sheepBuyCost} 金幣
              </button>
            </div>

            <div class="flex items-center justify-between gap-3 rounded-xl border border-[#96c97a]/30 bg-[#253120]/55 px-3.5 py-3">
              <div>
                <div id="shop-pasture-title" class="text-sm font-bold text-[#e7f6d8]">牧場擴建</div>
                <div id="shop-pasture-sub" class="text-xs text-[#b8cba8]">實體擴大圍欄並提高綿羊上限</div>
              </div>
              <button id="btn-upgrade-pasture" type="button" class="cta-amber cursor-pointer whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-extrabold tabular-nums">
                擴建
              </button>
            </div>
          </div>

          <div class="mt-4 flex items-center justify-between border-t border-[#e5c27b]/20 pt-3">
            <button id="shop-reset-save" type="button" class="cursor-pointer text-xs font-medium text-[#e9a496] underline-offset-4 hover:underline">
              重置存檔
            </button>
            <button id="shop-close-btn" type="button" class="btn-wood cursor-pointer rounded-xl px-5 py-2 text-xs font-bold">
              返回牧場 (E / Esc)
            </button>
          </div>
        </div>
      </div>
    `;

    this.backdrop = this.root.querySelector('#shop-backdrop')!;
    this.coinText = this.root.querySelector('#shop-coins')!;
    this.woolText = this.root.querySelector('#shop-wool')!;
    this.woolBreakdown = this.root.querySelector('#shop-wool-breakdown')!;
    this.feedText = this.root.querySelector('#shop-feed')!;
    this.sheepText = this.root.querySelector('#shop-sheep')!;
    this.sellOneBtn = this.root.querySelector('#btn-sell-one')!;
    this.sellAllBtn = this.root.querySelector('#btn-sell-all')!;
    this.buyFeedBtn = this.root.querySelector('#btn-buy-feed')!;
    this.buySheepBtn = this.root.querySelector('#btn-buy-sheep')!;
    this.buySheepSub = this.root.querySelector('#shop-buy-sheep-sub')!;
    this.pastureUpgradeTitle = this.root.querySelector('#shop-pasture-title')!;
    this.pastureUpgradeSub = this.root.querySelector('#shop-pasture-sub')!;
    this.pastureUpgradeBtn = this.root.querySelector('#btn-upgrade-pasture')!;
    this.resetBtn = this.root.querySelector('#shop-reset-save')!;

    this.sellOneBtn.addEventListener('click', () => this.callbacks.onSellOneWool());
    this.sellAllBtn.addEventListener('click', () => this.callbacks.onSellAllWool());
    this.buyFeedBtn.addEventListener('click', () => this.callbacks.onBuyFeed());
    this.buySheepBtn.addEventListener('click', () => this.callbacks.onBuySheep());
    this.pastureUpgradeBtn.addEventListener('click', () => this.callbacks.onUpgradePasture());
    this.root.querySelector('#shop-close-x')!.addEventListener('click', () => this.callbacks.onClose());
    this.root.querySelector('#shop-close-btn')!.addEventListener('click', () => this.callbacks.onClose());

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.callbacks.onClose();
    });

    this.resetBtn.addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        this.resetBtn.textContent = '再點一次確認重置';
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
    this.resetBtn.textContent = '重置存檔';
  }

  isOpen(): boolean {
    return this.isOpenState;
  }

  open(data: SaveData): void {
    this.isOpenState = true;
    this.update(data);
    this.backdrop.classList.remove('hidden');
  }

  close(): void {
    this.isOpenState = false;
    this.disarmReset();
    this.backdrop.classList.add('hidden');
  }

  update(data: SaveData): void {
    const cfg = ECONOMY_CONFIG;
    this.coinText.textContent = String(data.coins);
    this.woolText.textContent = String(data.wool);
    this.feedText.textContent = String(data.feed);
    const pastureCfg = getPastureTierConfig(data.pastureTier);
    const nextPasture = getNextPastureTierConfig(data.pastureTier);
    this.sheepText.textContent = `${data.sheep}/${pastureCfg.maxSheep}`;
    this.buySheepSub.textContent = `有機會獲得稀有金毛/櫻粉羊（目前上限 ${pastureCfg.maxSheep} 隻）`;

    this.woolBreakdown.innerHTML = SHEEP_VARIANTS.map((v) => {
      const count = data.woolInventory[v.id];
      return `<span class="inline-flex items-center gap-1 rounded-md bg-black/35 px-1.5 py-0.5 tabular-nums ${count > 0 ? 'text-[#fff4dc] font-bold' : 'text-[#9e8f77]'}"><span class="inline-block h-2 w-2 rounded-full" style="background:${v.uiColor}"></span>${v.woolName.replace('羊毛', '').replace('毛', '')} ×${count}</span>`;
    }).join('');

    const totalValue = calcWoolInventoryValue(data.woolInventory);
    const hasWool = data.wool > 0;
    this.sellOneBtn.disabled = !hasWool;
    this.sellAllBtn.disabled = !hasWool;
    this.sellAllBtn.textContent = hasWool ? `全賣 (+${totalValue})` : '無毛可賣';

    this.buyFeedBtn.disabled = data.coins < cfg.feedBundleCost;

    const fullSheep = data.sheep >= pastureCfg.maxSheep;
    this.buySheepBtn.disabled = fullSheep || data.coins < cfg.sheepBuyCost;
    this.buySheepBtn.textContent = fullSheep ? '已滿上限' : `${cfg.sheepBuyCost} 金幣`;

    if (nextPasture) {
      this.pastureUpgradeTitle.textContent = `擴建至 ${nextPasture.label}`;
      this.pastureUpgradeSub.textContent = `圍欄擴大為 ${nextPasture.width}×${nextPasture.depth}m · 綿羊上限 ${nextPasture.maxSheep} 隻`;
      this.pastureUpgradeBtn.disabled = data.coins < nextPasture.upgradeCost;
      this.pastureUpgradeBtn.textContent = `${nextPasture.upgradeCost} 金幣`;
    } else {
      this.pastureUpgradeTitle.textContent = `目前：${pastureCfg.label}`;
      this.pastureUpgradeSub.textContent = '已達最大牧場尺寸（上限 16 隻綿羊）';
      this.pastureUpgradeBtn.disabled = true;
      this.pastureUpgradeBtn.textContent = '已滿階級';
    }
  }

  dispose(): void {
    window.clearTimeout(this.resetTimer);
    this.root.innerHTML = '';
  }
}
