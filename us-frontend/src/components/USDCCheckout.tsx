import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useWallet } from '../contexts/WalletContext';
import { getSkus, type Sku } from '../services/catalog';
import {
  createOrder,
  fetchOrderHistory,
  type OrderPayload,
  type OrderResponse,
  type OrderHistoryItem,
} from '../services/order';

const PAYMENT_OPTIONS: Array<{ id: OrderPayload['paymentMethod']; label: string; description: string }> = [
  { id: 'card', label: '银行卡 / 法币', description: '线下刷卡或汇款，由财务人工确认' },
  { id: 'wallet', label: '交易所余额', description: '交易账户扣除，后台与订单引用匹配' },
  { id: 'usdc', label: 'USDC(线下)', description: '链下转账 USDC，上传凭证即可' },
];

const DEFAULT_EXCHANGE = 'binance';
const DEFAULT_PAIR = 'BTCUSDT';

function formatCurrencyFromCents(value?: number) {
  if (typeof value !== 'number') return '--';
  return (value / 100).toFixed(2);
}

function formatDateTime(value?: string) {
  if (!value) return '--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--';
  return date.toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function orderStatusClass(status: string) {
  switch (status) {
    case 'paid':
      return 'bg-emerald-900 text-emerald-200';
    case 'pending':
    case 'pending_payment':
      return 'bg-amber-900 text-amber-100';
    case 'active':
      return 'bg-indigo-900 text-indigo-100';
    case 'liquidated':
      return 'bg-rose-900 text-rose-100';
    default:
      return 'bg-slate-800 text-slate-200';
  }
}

function shorten(address?: string | null) {
  if (!address) return '未连接';
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function generateOrderRef() {
  return `ORDER-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function USDCCheckout() {
  const { wallet, account, isConnected, isConnecting, connectWallet, disconnectWallet } = useWallet();

  const [skus, setSkus] = useState<Sku[]>([]);
  const [selectedSku, setSelectedSku] = useState<Sku | null>(null);
  const [exchange, setExchange] = useState(DEFAULT_EXCHANGE);
  const [pair, setPair] = useState(DEFAULT_PAIR);
  const [orderRef, setOrderRef] = useState(generateOrderRef());
  const [paymentMethod, setPaymentMethod] = useState<OrderPayload['paymentMethod']>('card');
  const [walletInput, setWalletInput] = useState('');
  const [memo, setMemo] = useState('');
  const [orderResult, setOrderResult] = useState<OrderResponse | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingSkus, setIsLoadingSkus] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [orderHistory, setOrderHistory] = useState<OrderHistoryItem[]>([]);

  useEffect(() => {
    if (wallet && !walletInput) {
      setWalletInput(wallet);
    }
  }, [wallet, walletInput]);

  useEffect(() => {
    let cancelled = false;
    async function loadSkus() {
      try {
        setIsLoadingSkus(true);
        const list = await getSkus();
        if (cancelled) return;
        setSkus(list);
        if (!selectedSku && list.length > 0) {
          setSelectedSku(list[0]);
          setExchange(list[0].exchange ?? DEFAULT_EXCHANGE);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message ?? '无法加载产品');
        }
      } finally {
        if (!cancelled) setIsLoadingSkus(false);
      }
    }
    loadSkus();
    return () => {
      cancelled = true;
    };
  }, [selectedSku]);

  const fetchHistory = useCallback(async (targetWallet?: string) => {
    const effectiveWallet = (targetWallet ?? walletInput ?? wallet ?? '').trim();
    if (!effectiveWallet) {
      setOrderHistory([]);
      setHistoryError('');
      return;
    }
    try {
      setHistoryLoading(true);
      setHistoryError('');
      const history = await fetchOrderHistory(effectiveWallet);
      const sorted = [...history].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setOrderHistory(sorted);
    } catch (err: any) {
      setHistoryError(err?.message ?? '无法同步订单');
      setOrderHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, [wallet, walletInput]);

  useEffect(() => {
    if (wallet) {
      fetchHistory(wallet);
    }
  }, [wallet, fetchHistory]);

  const insights = useMemo(() => {
    if (!orderHistory.length) return null;
    const pending = orderHistory.filter(item => item.status === 'pending_payment' || item.status === 'pending').length;
    const paid = orderHistory.filter(item => item.status === 'paid').length;
    const totalPremium = orderHistory.reduce((sum, item) => sum + (item.premium ?? 0), 0);
    return {
      total: orderHistory.length,
      pending,
      paid,
      totalPremium,
      lastOrder: orderHistory[0],
    };
  }, [orderHistory]);

  const handleCreateOrder = async () => {
    if (!selectedSku) {
      setError('请选择要购买的产品');
      return;
    }

    const walletAddress = (walletInput || wallet || '').trim();
    if (!walletAddress) {
      setError('请填写归属钱包地址');
      return;
    }

    const payload: OrderPayload = {
      skuId: selectedSku.id,
      exchange: (exchange || DEFAULT_EXCHANGE).trim(),
      pair: (pair || DEFAULT_PAIR).toUpperCase(),
      orderRef: (orderRef || generateOrderRef()).trim(),
      wallet: walletAddress,
      premium: selectedSku.premium,
      payout: selectedSku.payout,
      paymentMethod,
      memo: memo || undefined,
    } as OrderPayload & { memo?: string };

    setIsSubmitting(true);
    setStatusMessage('正在创建订单...');
    setError('');

    try {
      const result = await createOrder(payload);
      setOrderResult(result);
      setStatusMessage('✅ 订单已创建，后台会按照订单引用匹配线下支付');
      setOrderRef(generateOrderRef());
      await fetchHistory(walletAddress);
    } catch (err: any) {
      console.error('订单创建失败:', err);
      setError(err?.message ?? '创建订单失败');
      setStatusMessage('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const recentOrders = useMemo(() => orderHistory.slice(0, 4), [orderHistory]);

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-800 bg-gradient-to-r from-slate-900 via-slate-900 to-slate-950 p-8 shadow-2xl shadow-indigo-950/30">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.3em] text-indigo-300">Direct Checkout</p>
            <h1 className="mt-3 text-4xl font-semibold text-white">用户线下下单 · 即刻落库</h1>
            <p className="mt-4 text-base text-slate-300">
              这是我们在其他项目中复用的成熟直购模块：不依赖链上支付，所有订单即时写入系统并可实时查询。
            </p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-sm text-slate-300">
            <div className="text-xs uppercase text-slate-500">模块说明</div>
            <p className="mt-2 text-slate-300">
              - 用户直接提交订单，右侧可查看历史与额度。
              <br />- 支付通过银行卡 / 交易所余额等线下方式完成，后台做对账。
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
            <div className="flex flex-wrap gap-6">
              {['连接账户', '填写订单', '订单管理'].map((label, index) => (
                <div key={label} className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500 text-white text-sm font-semibold">
                    {index + 1}
                  </div>
                  <div>
                    <div className="text-sm font-medium text-white">{label}</div>
                    <div className="text-xs text-slate-400">
                      {index === 0 && '绑定订单归属信息'}
                      {index === 1 && '填写交易对与支付方式'}
                      {index === 2 && '随时查看落库状态'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold text-white">1. 选择保障方案</h2>
                <p className="text-sm text-slate-400">产品定价来自后台 SKU，金额默认取保费，可自定义。</p>
              </div>
              {isLoadingSkus && <span className="text-xs text-slate-400">加载产品...</span>}
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {skus.map((sku) => {
                const active = selectedSku?.id === sku.id;
                return (
                  <button
                    key={sku.id}
                    type="button"
                    onClick={() => {
                      setSelectedSku(sku);
                      setExchange(sku.exchange ?? DEFAULT_EXCHANGE);
                    }}
                    className={`rounded-2xl border p-4 text-left transition-all ${
                      active ? 'border-indigo-500 bg-indigo-500/15 ring-2 ring-indigo-500/40' : 'border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm text-slate-400">SKU</div>
                        <div className="text-lg font-semibold text-white">{sku.title}</div>
                      </div>
                      <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
                        {sku.exchange?.toUpperCase() ?? 'EXCHANGE'}
                      </span>
                    </div>
                    <div className="mt-4 flex items-end justify-between">
                      <div>
                        <div className="text-xs uppercase text-slate-500">Premium</div>
                        <div className="text-2xl font-semibold text-white">${formatCurrencyFromCents(sku.premium)}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs uppercase text-slate-500">Coverage</div>
                        <div className="text-lg font-semibold text-emerald-400">${formatCurrencyFromCents(sku.payout)}</div>
                      </div>
                    </div>
                  </button>
                );
              })}

              {!skus.length && !isLoadingSkus && (
                <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
                  暂无可售产品。
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 space-y-6">
            <header>
              <h2 className="text-xl font-semibold text-white">2. 填写订单要素</h2>
              <p className="text-sm text-slate-400">无需链上交易，提交后即可在后台匹配线下支付。</p>
            </header>

            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <label className="text-xs uppercase text-slate-500">归属钱包</label>
                <input
                  type="text"
                  value={walletInput}
                  onChange={(e) => setWalletInput(e.target.value)}
                  placeholder="0x..."
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2 font-mono text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs uppercase text-slate-500">交易所</label>
                <input
                  type="text"
                  value={exchange}
                  onChange={(e) => setExchange(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs uppercase text-slate-500">交易对</label>
                <input
                  type="text"
                  value={pair}
                  onChange={(e) => setPair(e.target.value.toUpperCase())}
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs uppercase text-slate-500">订单引用</label>
                <div className="mt-2 flex gap-3">
                  <input
                    type="text"
                    value={orderRef}
                    onChange={(e) => setOrderRef(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2 font-mono text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setOrderRef(generateOrderRef())}
                    className="rounded-xl border border-slate-700 px-3 text-xs text-slate-300 hover:border-indigo-500"
                  >
                    重新生成
                  </button>
                </div>
              </div>
              <div>
                <label className="text-xs uppercase text-slate-500">备注 (可填支付凭证)</label>
                <input
                  type="text"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  placeholder="例如: Wire#20241025 或 客户邮箱"
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
              <div className="text-xs uppercase text-slate-500">支付方式</div>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                {PAYMENT_OPTIONS.map((option) => (
                  <label
                    key={option.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${
                      paymentMethod === option.id ? 'border-indigo-500 bg-indigo-500/10' : 'border-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={option.id}
                      checked={paymentMethod === option.id}
                      onChange={() => setPaymentMethod(option.id)}
                      className="mt-1"
                    />
                    <div>
                      <div className="text-sm font-semibold text-white">{option.label}</div>
                      <div className="text-xs text-slate-400">{option.description}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 text-sm text-slate-300">
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <div className="text-xs uppercase text-slate-500">当前钱包</div>
                  <div className="font-mono text-white">{wallet ? wallet : '未连接'}</div>
                </div>
                <div>
                  <div className="text-xs uppercase text-slate-500">保费 / 赔付</div>
                  <div className="text-white">${formatCurrencyFromCents(selectedSku?.premium)} / ${formatCurrencyFromCents(selectedSku?.payout)}</div>
                </div>
                <div>
                  <div className="text-xs uppercase text-slate-500">支付方式</div>
                  <div className="text-white">{PAYMENT_OPTIONS.find(p => p.id === paymentMethod)?.label}</div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={isConnected ? disconnectWallet : connectWallet}
                disabled={isConnecting}
                className="flex-1 rounded-xl border border-slate-700 px-4 py-3 text-sm font-semibold text-white transition hover:border-indigo-500 disabled:opacity-50"
              >
                {isConnected ? '断开钱包' : isConnecting ? '连接中...' : '连接钱包'}
              </button>
              <button
                type="button"
                onClick={handleCreateOrder}
                disabled={isSubmitting}
                className="flex-1 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:bg-slate-700"
              >
                {isSubmitting ? '创建中...' : '创建订单'}
              </button>
            </div>

            {orderResult && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 text-sm text-slate-200">
                <div className="text-xs uppercase text-slate-500">最新订单</div>
                <div className="mt-1 font-mono break-all text-white">{orderResult.orderId}</div>
                <div className="mt-2 grid gap-3 md:grid-cols-2">
                  <div>
                    <div className="text-xs text-slate-500">状态</div>
                    <div className="text-white">{orderResult.status}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">创建时间</div>
                    <div className="text-white">{formatDateTime(orderResult.createdAt)}</div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {(statusMessage || error) && (
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
              {statusMessage && <div className="text-sm text-emerald-300">{statusMessage}</div>}
              {error && <div className="text-sm text-rose-300">{error}</div>}
            </section>
          )}

          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold text-white">3. 订单管理</h2>
                <p className="text-sm text-slate-400">支持按钱包实时查询，默认展示最近 4 笔。</p>
              </div>
              <button
                type="button"
                onClick={() => fetchHistory(walletInput || wallet)}
                disabled={historyLoading}
                className="rounded-xl border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:border-indigo-500 disabled:opacity-50"
              >
                {historyLoading ? '同步中...' : '同步订单'}
              </button>
            </div>
            {historyError && (
              <div className="mb-4 rounded-xl border border-amber-700 bg-amber-900/40 p-3 text-sm text-amber-200">
                {historyError}
              </div>
            )}
            {recentOrders.length === 0 && !historyLoading ? (
              <p className="text-sm text-slate-400">暂无订单记录。</p>
            ) : (
              <ul className="space-y-3">
                {recentOrders.map((item) => (
                  <li key={item.id} className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-white">{item.skuId}</div>
                        <div className="text-xs text-slate-500">{formatDateTime(item.createdAt)}</div>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${orderStatusClass(item.status)}`}>
                        {item.status}
                      </span>
                    </div>
                    <div className="mt-3 grid gap-3 text-sm text-slate-300 md:grid-cols-3">
                      <div>
                        <div className="text-xs text-slate-500">保费</div>
                        <div className="text-white">${formatCurrencyFromCents(item.premium)}</div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500">赔付上限</div>
                        <div className="text-emerald-400">${formatCurrencyFromCents(item.payout)}</div>
                      </div>
                      <div>
                        <div className="text-xs text-slate-500">订单引用</div>
                        <div className="font-mono text-xs text-slate-200 break-all">{item.orderRef}</div>
                      </div>
                    </div>
                    <div className="mt-3 flex gap-3 text-sm">
                      <a href={`/order/${item.id}`} className="text-indigo-300 hover:text-indigo-200">
                        查看详情
                      </a>
                      <a href={`/claim?orderId=${item.id}`} className="text-rose-300 hover:text-rose-200">
                        申请理赔
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-6">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs uppercase text-slate-500">当前用户</div>
                <div className="text-lg font-semibold text-white">{shorten(walletInput || account)}</div>
                <div className="text-xs text-slate-400">{walletInput ? '使用自定义钱包' : isConnected ? '已绑定 Wallet' : '未连接'}</div>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${isConnected ? 'bg-emerald-600/20 text-emerald-300' : 'bg-amber-600/20 text-amber-200'}`}>
                {isConnected ? 'Connected' : 'Disconnected'}
              </span>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-4 text-center">
              <div className="rounded-xl border border-slate-800/80 bg-slate-900/40 p-3">
                <div className="text-xs uppercase text-slate-500">累计订单</div>
                <div className="text-2xl font-semibold text-white">{insights?.total ?? 0}</div>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-slate-900/40 p-3">
                <div className="text-xs uppercase text-slate-500">待支付</div>
                <div className="text-2xl font-semibold text-amber-300">{insights?.pending ?? 0}</div>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-900/40 p-4 text-sm text-slate-300">
              <div className="flex items-center justify-between">
                <span>累计保费</span>
                <span className="text-xl font-semibold text-white">${formatCurrencyFromCents(insights?.totalPremium)}</span>
              </div>
              <p className="mt-2 text-xs text-slate-500">支付全部在线下完成，系统根据钱包+引用自动对账。</p>
            </div>

            {insights?.lastOrder && (
              <div className="mt-4 rounded-xl border border-slate-800/80 bg-slate-900/40 p-4 text-sm text-slate-300">
                <div className="text-xs uppercase text-slate-500">最新订单</div>
                <div className="mt-1 font-mono text-white break-all">{insights.lastOrder.id}</div>
                <div className="text-xs text-slate-500">{formatDateTime(insights.lastOrder.createdAt)}</div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-6 text-sm text-slate-300">
            <h3 className="text-base font-semibold text-white">操作提示</h3>
            <ul className="mt-3 space-y-2">
              <li>· 不需要链上交易，支付完成后财务对账即可。</li>
              <li>· 可在订单详情页上传凭证或发起理赔。</li>
              <li>· 有大额额度/批量需求请联系 support@liqpass.xyz。</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default USDCCheckout;
