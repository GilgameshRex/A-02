import type { SaveData } from '../config/economyConfig';
import { MILESTONE_DEFINITIONS, WEATHER_META } from '../config/goalsConfig';
import { getPastureTierConfig } from '../config/pastureTiers';

export interface GoalsCallbacks {
  onClaimOrder: (orderId: string) => void;
  onClaimMilestone: (milestoneId: string) => void;
  onClose: () => void;
}

type GoalsTab = 'orders' | 'milestones' | 'revenue';

export function getMilestoneProgress(
  id: string,
  data: SaveData,
): { current: number; target: number; done: boolean } {
  switch (id) {
    case 'first_shear':
      return { current: data.totalSheared, target: 3, done: data.totalSheared >= 3 };
    case 'sheep_5':
      return { current: data.sheep, target: 5, done: data.sheep >= 5 };
    case 'first_lamb':
      return { current: data.totalLambsBorn, target: 1, done: data.totalLambsBorn >= 1 };
    case 'furniture_4': {
      const placed = data.placedFurniture.length;
      return { current: placed, target: 4, done: placed >= 4 };
    }
    case 'earn_300':
      return { current: data.totalCoinsEarned, target: 300, done: data.totalCoinsEarned >= 300 };
    case 'house_lv2':
      return { current: data.houseTier, target: 2, done: data.houseTier >= 2 };
    case 'pasture_lv2':
      return { current: data.pastureTier, target: 2, done: data.pastureTier >= 2 };
    case 'earn_800':
      return { current: data.totalCoinsEarned, target: 800, done: data.totalCoinsEarned >= 800 };
    default:
      return { current: 0, target: 1, done: false };
  }
}

export function countClaimableGoals(data: SaveData): number {
  let count = 0;
  for (const order of data.dailyOrders) {
    if (!order.claimed && order.progress >= order.target) count++;
  }
  for (const m of MILESTONE_DEFINITIONS) {
    if (!data.claimedMilestones.includes(m.id) && getMilestoneProgress(m.id, data).done) {
      count++;
    }
  }
  return count;
}

/**
 * 牧場目標、里程碑與每日營收成長曲線面板（G 鍵或右上角按鈕開啟）。
 */
export class GoalsModal {
  private readonly root: HTMLElement;
  private readonly callbacks: GoalsCallbacks;

  private backdrop!: HTMLElement;
  private tabBar!: HTMLElement;
  private contentArea!: HTMLElement;
  private weatherSummary!: HTMLElement;

  private activeTab: GoalsTab = 'orders';
  private isOpenState = false;
  private latestData: SaveData | null = null;

  constructor(root: HTMLElement, callbacks: GoalsCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.renderShell();
  }

  private renderShell(): void {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
      <div id="goals-backdrop" class="pointer-events-auto hidden fixed inset-0 flex items-center justify-center bg-black/52 p-4">
        <div class="wood-card flex max-h-[88vh] w-full max-w-lg flex-col rounded-2xl p-5 sm:p-6">
          <div class="flex items-start justify-between gap-3 border-b border-[#e5c27b]/25 pb-3">
            <div>
              <h2 class="text-xl font-extrabold tracking-wide text-[#fff3d6]">牧場目標與營收</h2>
              <p id="goals-weather-summary" class="mt-0.5 text-xs text-[#ccb998]"></p>
            </div>
            <button id="goals-close-x" type="button" aria-label="關閉目標面板"
              class="btn-wood h-8 w-8 cursor-pointer rounded-lg text-sm font-bold leading-none">
              ✕
            </button>
          </div>

          <div id="goals-tabs" class="mt-3.5 flex flex-wrap gap-1.5 border-b border-[#e5c27b]/15 pb-3"></div>
          <div id="goals-content" class="mt-4 overflow-y-auto pr-0.5"></div>

          <div class="mt-4 flex justify-end border-t border-[#e5c27b]/20 pt-3">
            <button id="goals-close-btn" type="button" class="btn-wood cursor-pointer rounded-xl px-5 py-2 text-xs font-bold">
              返回牧場 (G / Esc)
            </button>
          </div>
        </div>
      </div>
    `;
    this.root.appendChild(wrapper.firstElementChild!);

    this.backdrop = this.root.querySelector('#goals-backdrop')!;
    this.tabBar = this.root.querySelector('#goals-tabs')!;
    this.contentArea = this.root.querySelector('#goals-content')!;
    this.weatherSummary = this.root.querySelector('#goals-weather-summary')!;

    this.root.querySelector('#goals-close-x')!.addEventListener('click', () => this.callbacks.onClose());
    this.root.querySelector('#goals-close-btn')!.addEventListener('click', () => this.callbacks.onClose());
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.callbacks.onClose();
    });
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
    this.backdrop.classList.add('hidden');
  }

  update(data: SaveData): void {
    this.latestData = data;
    const wm = WEATHER_META[data.weather];
    const pastureCfg = getPastureTierConfig(data.pastureTier);
    this.weatherSummary.textContent = `第 ${data.day} 天 · ${wm.label}（${wm.description}）· ${pastureCfg.label}`;
    this.renderTabs(data);
    this.renderContent(data);
  }

  private renderTabs(data: SaveData): void {
    const orderReady = data.dailyOrders.filter((o) => !o.claimed && o.progress >= o.target).length;
    const mileReady = MILESTONE_DEFINITIONS.filter(
      (m) => !data.claimedMilestones.includes(m.id) && getMilestoneProgress(m.id, data).done,
    ).length;

    const tabs: { id: GoalsTab; label: string; badge: number }[] = [
      { id: 'orders', label: '每日訂單', badge: orderReady },
      { id: 'milestones', label: '牧場里程碑', badge: mileReady },
      { id: 'revenue', label: '營收成長曲線', badge: 0 },
    ];

    this.tabBar.innerHTML = tabs
      .map((t) => {
        const active = t.id === this.activeTab;
        const cls = active
          ? 'bg-[#e6b348] text-[#201507] font-extrabold'
          : 'bg-black/25 text-[#d8c7a7] hover:bg-white/10 font-semibold';
        const badge =
          t.badge > 0
            ? `<span class="ml-1.5 inline-block rounded-full bg-[#c94a3a] px-1.5 py-0.2 text-[10px] font-extrabold text-white">${t.badge}</span>`
            : '';
        return `<button data-gtab="${t.id}" type="button" class="cursor-pointer rounded-lg px-3.5 py-1.5 text-xs transition ${cls}">${t.label}${badge}</button>`;
      })
      .join('');

    this.tabBar.querySelectorAll<HTMLButtonElement>('button[data-gtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.gtab as GoalsTab;
        if (this.latestData) this.update(this.latestData);
      });
    });
  }

  private renderContent(data: SaveData): void {
    if (this.activeTab === 'orders') {
      this.contentArea.innerHTML = `
        <div class="space-y-2.5">
          ${data.dailyOrders
            .map((order) => {
              const pct = Math.min(100, Math.round((order.progress / Math.max(1, order.target)) * 100));
              const canClaim = !order.claimed && order.progress >= order.target;
              const rewardLabel =
                order.rewardFeed > 0
                  ? `+${order.rewardCoins} 金幣 · +${order.rewardFeed} 飼料`
                  : `+${order.rewardCoins} 金幣`;
              return `
                <div class="flex items-center justify-between gap-3 rounded-xl border border-[#e5c27b]/22 bg-black/22 p-3.5">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-sm font-bold text-[#fff4dd]">${order.title}</span>
                      <span class="text-xs font-semibold tabular-nums text-[#f2ca7d]">${Math.min(order.progress, order.target)}/${order.target}</span>
                    </div>
                    <div class="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/40">
                      <div class="h-full rounded-full ${order.claimed || canClaim ? 'bg-[#76cc68]' : 'bg-[#e6b348]'}" style="width:${pct}%"></div>
                    </div>
                    <div class="mt-1.5 text-[11px] text-[#cbb896]">獎勵：${rewardLabel}</div>
                  </div>
                  <button data-claim-order="${order.id}" type="button" ${canClaim ? '' : 'disabled'}
                    class="${canClaim ? 'cta-amber' : 'btn-wood'} shrink-0 cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-extrabold">
                    ${order.claimed ? '已領取' : canClaim ? '領取' : '進行中'}
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
      `;

      this.contentArea.querySelectorAll<HTMLButtonElement>('button[data-claim-order]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onClaimOrder(btn.dataset.claimOrder!);
        });
      });
      return;
    }

    if (this.activeTab === 'milestones') {
      this.contentArea.innerHTML = `
        <div class="space-y-2.5">
          ${MILESTONE_DEFINITIONS.map((m) => {
            const p = getMilestoneProgress(m.id, data);
            const claimed = data.claimedMilestones.includes(m.id);
            const canClaim = !claimed && p.done;
            const pct = Math.min(100, Math.round((p.current / Math.max(1, p.target)) * 100));
            return `
              <div class="flex items-center justify-between gap-3 rounded-xl border border-[#e5c27b]/22 bg-black/22 p-3.5">
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-sm font-bold text-[#fff4dd]">${m.title}</span>
                    <span class="text-[11px] font-semibold tabular-nums text-[#f2ca7d]">${Math.min(p.current, p.target)}/${p.target}</span>
                  </div>
                  <div class="mt-0.5 text-[11px] text-[#cbb896]">${m.description}</div>
                  <div class="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/40">
                    <div class="h-full rounded-full ${claimed || canClaim ? 'bg-[#76cc68]' : 'bg-[#e6b348]'}" style="width:${pct}%"></div>
                  </div>
                </div>
                <button data-claim-mile="${m.id}" type="button" ${canClaim ? '' : 'disabled'}
                  class="${canClaim ? 'cta-amber' : 'btn-wood'} shrink-0 cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-extrabold tabular-nums">
                  ${claimed ? '已完成' : canClaim ? `領 +${m.rewardCoins}` : `+${m.rewardCoins}`}
                </button>
              </div>
            `;
          }).join('')}
        </div>
      `;

      this.contentArea.querySelectorAll<HTMLButtonElement>('button[data-claim-mile]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.callbacks.onClaimMilestone(btn.dataset.claimMile!);
        });
      });
      return;
    }

    // 每日營收成長曲線（近 7 天 + 今日即時營收）
    const series = [
      ...data.dailyRevenueLog.filter((e) => e.day !== data.day).slice(-6),
      { day: data.day, earned: data.todayRevenue },
    ];
    const maxVal = Math.max(80, ...series.map((e) => e.earned));
    const chartW = 400;
    const chartH = 140;
    const padL = 36;
    const padR = 16;
    const padT = 18;
    const padB = 28;
    const innerW = chartW - padL - padR;
    const innerH = chartH - padT - padB;

    const pts = series.map((entry, idx) => {
      const x =
        series.length === 1
          ? padL + innerW / 2
          : padL + (idx / (series.length - 1)) * innerW;
      const y = padT + innerH - (entry.earned / maxVal) * innerH;
      return { ...entry, x, y };
    });

    const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPath =
      pts.length > 1
        ? `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${padT + innerH} L${pts[0].x.toFixed(1)},${padT + innerH} Z`
        : '';

    this.contentArea.innerHTML = `
      <div class="space-y-3.5">
        <div class="grid grid-cols-4 gap-2 text-center">
          <div class="rounded-xl bg-black/25 px-2 py-2">
            <div class="text-[11px] text-[#cdbba0]">今日營收</div>
            <div class="mt-0.5 text-base font-extrabold tabular-nums text-[#ffd873]">${data.todayRevenue}</div>
          </div>
          <div class="rounded-xl bg-black/25 px-2 py-2">
            <div class="text-[11px] text-[#cdbba0]">累計收益</div>
            <div class="mt-0.5 text-base font-extrabold tabular-nums text-[#fff3d6]">${data.totalCoinsEarned}</div>
          </div>
          <div class="rounded-xl bg-black/25 px-2 py-2">
            <div class="text-[11px] text-[#cdbba0]">累計剪毛</div>
            <div class="mt-0.5 text-base font-extrabold tabular-nums text-[#f2ca7d]">${data.totalSheared}</div>
          </div>
          <div class="rounded-xl bg-black/25 px-2 py-2">
            <div class="text-[11px] text-[#cdbba0]">誕生小羊</div>
            <div class="mt-0.5 text-base font-extrabold tabular-nums text-[#d8eaaf]">${data.totalLambsBorn}</div>
          </div>
        </div>

        <div class="rounded-xl border border-[#e5c27b]/25 bg-black/28 p-3.5">
          <div class="mb-2 flex items-center justify-between text-xs font-bold text-[#ffe5a6]">
            <span>每日營收趨勢（金幣）</span>
            <span class="text-[11px] font-medium text-[#cbb896]">含售毛、訂單與里程碑獎勵</span>
          </div>
          <svg viewBox="0 0 ${chartW} ${chartH}" class="h-40 w-full overflow-visible" aria-label="每日營收曲線">
            <line x1="${padL}" y1="${padT}" x2="${chartW - padR}" y2="${padT}" stroke="rgba(229,194,123,0.18)" stroke-dasharray="3 3"/>
            <line x1="${padL}" y1="${padT + innerH / 2}" x2="${chartW - padR}" y2="${padT + innerH / 2}" stroke="rgba(229,194,123,0.18)" stroke-dasharray="3 3"/>
            <line x1="${padL}" y1="${padT + innerH}" x2="${chartW - padR}" y2="${padT + innerH}" stroke="rgba(229,194,123,0.35)"/>
            <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" fill="#b8a586" font-size="10">${maxVal}</text>
            <text x="${padL - 6}" y="${padT + innerH / 2 + 4}" text-anchor="end" fill="#b8a586" font-size="10">${Math.round(maxVal / 2)}</text>
            <text x="${padL - 6}" y="${padT + innerH + 4}" text-anchor="end" fill="#b8a586" font-size="10">0</text>
            ${areaPath ? `<path d="${areaPath}" fill="rgba(235, 179, 54, 0.22)"/>` : ''}
            ${pts.length > 1 ? `<path d="${linePath}" fill="none" stroke="#ffd25e" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
            ${pts
              .map(
                (p) => `
                  <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.2" fill="#ffe28a" stroke="#2c1d0b" stroke-width="1.6"/>
                  <text x="${p.x.toFixed(1)}" y="${(p.y - 8).toFixed(1)}" text-anchor="middle" fill="#fff2cc" font-size="9.5" font-weight="700">${p.earned}</text>
                  <text x="${p.x.toFixed(1)}" y="${chartH - 8}" text-anchor="middle" fill="#cbb896" font-size="10">D${p.day}</text>
                `,
              )
              .join('')}
          </svg>
        </div>
      </div>
    `;
  }

  dispose(): void {
    this.backdrop.remove();
  }
}
