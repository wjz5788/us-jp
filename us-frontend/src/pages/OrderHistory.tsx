import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWallet } from '../contexts/WalletContext';
import {
  fetchOrderHistory,
  type OrderHistoryItem,
  type OrderHistoryResponse,
} from '../services/order';

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'pending_payment', label: '待支付' },
  { value: 'pending', label: '待处理' },
  { value: 'created', label: '已创建' },
  { value: 'paid', label: '已支付' },
  { value: 'active', label: '生效中' },
  { value: 'expired', label: '已过期' },
  { value: 'liquidated', label: '已爆仓' },
  { value: 'claimed', label: '已理赔' },
];

const PAGE_SIZE = 10;

export function OrderHistoryPage() {
  const navigate = useNavigate();
  const { account, isConnected } = useWallet();

  const [ordersResponse, setOrdersResponse] = useState<OrderHistoryResponse | null>(null);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<OrderHistoryItem | null>(null);

  const handleStatusToggle = (status: string) => {
    setSelectedStatuses((prev) =>
      prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status]
    );
  };

  const normalizeDate = (value: string, endOfDay = false) => {
    if (!value) return undefined;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return undefined;
    if (endOfDay) {
      date.setHours(23, 59, 59, 999);
    } else {
      date.setHours(0, 0, 0, 0);
    }
    return date.toISOString();
  };

  const loadOrders = useCallback(
    async (targetPage = page) => {
      if (!account) return;
      setLoading(true);
      setError('');
      try {
        const response = await fetchOrderHistory({
          wallet: account,
          page: targetPage,
          pageSize: PAGE_SIZE,
          status: selectedStatuses,
          search: searchTerm.trim() || undefined,
          from: normalizeDate(dateFrom, false),
          to: normalizeDate(dateTo, true),
        });
        setOrdersResponse(response);
        setPage(response.meta.page);
      } catch (err: any) {
        console.error('获取订单失败:', err);
        setError(err.message || '获取订单失败');
      } finally {
        setLoading(false);
      }
    },
    [account, dateFrom, dateTo, page, searchTerm, selectedStatuses]
  );

  useEffect(() => {
    if (isConnected && account) {
      setPage(1);
      loadOrders(1);
    }
  }, [isConnected, account, loadOrders]);

  const totalPages = useMemo(() => {
    if (!ordersResponse) return 1;
    return Math.max(1, Math.ceil(ordersResponse.meta.total / ordersResponse.meta.pageSize));
  }, [ordersResponse]);

  const handleApplyFilters = () => {
    setPage(1);
    loadOrders(1);
  };

  const handleClearFilters = () => {
    setSelectedStatuses([]);
    setSearchTerm('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    if (account) {
      loadOrders(1);
    }
  };

  const formatCurrency = (amount: number) => (amount / 100).toFixed(4);
  const formatDateTime = (value: string) =>
    new Date(value).toLocaleString('zh-CN', { hour12: false });

  const getStatusBadge = (status: string) => {
    const map: Record<string, { label: string; className: string }> = {
      pending_payment: { label: '待支付', className: 'bg-amber-900 text-amber-200' },
      pending: { label: '待处理', className: 'bg-amber-900 text-amber-200' },
      created: { label: '已创建', className: 'bg-slate-800 text-slate-200' },
      paid: { label: '已支付', className: 'bg-emerald-900 text-emerald-200' },
      active: { label: '生效中', className: 'bg-blue-900 text-blue-200' },
      expired: { label: '已过期', className: 'bg-slate-700 text-slate-200' },
      liquidated: { label: '已爆仓', className: 'bg-rose-900 text-rose-200' },
      claimed: { label: '已理赔', className: 'bg-purple-900 text-purple-200' },
    };
    const fallback = { label: status, className: 'bg-slate-700 text-slate-200' };
    return map[status] ?? fallback;
  };

  const items = ordersResponse?.items ?? [];

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-4xl font-bold text-white">订单管理</h1>
          <p className="text-slate-400 text-sm mt-2">
            查看并筛选您所有的订单，支持状态、时间和关键字查询
          </p>
        </div>
        <div className="text-sm text-slate-400">
          数据更新至：{' '}
          {ordersResponse ? new Date().toLocaleTimeString('zh-CN', { hour12: false }) : '--'}
        </div>
      </div>

      <section className="bg-slate-800/70 border border-slate-700 rounded-2xl p-6 space-y-4">
        <div className="grid gap-4 md:grid-cols-[2fr_1fr_1fr_auto]">
          <div>
            <label className="text-xs text-slate-400 block mb-2">关键词</label>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="订单号 / 引用 / 交易对"
              className="w-full rounded-lg bg-slate-900/60 border border-slate-700 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-2">开始日期</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-lg bg-slate-900/60 border border-slate-700 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="text-xs text-slate-400 block mb-2">结束日期</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-lg bg-slate-900/60 border border-slate-700 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="flex gap-2 md:flex-col md:items-stretch">
            <button
              onClick={handleApplyFilters}
              disabled={loading || !account}
              className="flex-1 rounded-lg bg-indigo-600 px-4 py-2 text-white font-semibold hover:bg-indigo-500 disabled:bg-slate-600"
            >
              {loading ? '筛选中...' : '应用筛选'}
            </button>
            <button
              type="button"
              onClick={handleClearFilters}
              className="flex-1 rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:border-slate-500"
            >
              清除
            </button>
          </div>
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-2">订单状态</label>
          <div className="flex flex-wrap gap-2">
            {STATUS_OPTIONS.map(({ value, label }) => {
              const active = selectedStatuses.includes(value);
              return (
                <button
                  type="button"
                  key={value}
                  onClick={() => handleStatusToggle(value)}
                  className={`rounded-full px-3 py-1 text-sm ${
                    active
                      ? 'bg-indigo-500 text-white'
                      : 'bg-slate-900/50 border border-slate-700 text-slate-300'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {!isConnected && (
          <div className="rounded-xl border border-amber-800 bg-amber-950/40 px-4 py-3 text-sm text-amber-200">
            请先连接钱包以加载订单。
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-800 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}
      </section>

      <section className="bg-slate-900/60 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-800">
            <thead className="bg-slate-900/80 text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3 text-left">订单</th>
                <th className="px-4 py-3 text-left">产品 / 交易对</th>
                <th className="px-4 py-3 text-left">保费 / 赔付</th>
                <th className="px-4 py-3 text-left">状态</th>
                <th className="px-4 py-3 text-left">最新支付</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-sm">
              {loading && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    正在加载订单...
                  </td>
                </tr>
              )}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    暂无订单记录
                  </td>
                </tr>
              )}
              {items.map((order) => {
                const statusBadge = getStatusBadge(order.status);
                return (
                  <tr key={order.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3 align-top">
                      <div className="font-mono text-xs text-slate-300">{order.id}</div>
                      <div className="text-xs text-slate-500">{order.orderRef}</div>
                      <div className="text-xs text-slate-500">{formatDateTime(order.createdAt)}</div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="text-white font-medium">{order.skuId}</div>
                      <div className="text-xs text-slate-400">{order.pair}</div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="text-white">{formatCurrency(order.premium)} USDC</div>
                      <div className="text-emerald-400">{formatCurrency(order.payout)} USDC</div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span
                        className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${statusBadge.className}`}
                      >
                        {statusBadge.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      {order.latestPayment ? (
                        <div>
                          <div className="text-white font-mono text-xs break-all">
                            {order.latestPayment.txHash.slice(0, 10)}...
                          </div>
                          <div className="text-xs text-slate-400">
                            {order.latestPayment.amountUSDC.toFixed(4)} USDC
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500">暂无</span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-right space-x-2">
                      <button
                        onClick={() => setSelectedOrder(order)}
                        className="rounded-lg border border-slate-600 px-3 py-1 text-xs text-slate-200 hover:border-indigo-500"
                      >
                        查看
                      </button>
                      <button
                        onClick={() => navigate(`/order/${order.id}`)}
                        className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500"
                      >
                        详情页
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {items.length > 0 && (
          <div className="flex flex-col gap-3 border-t border-slate-800 px-4 py-3 text-sm text-slate-300 md:flex-row md:items-center md:justify-between">
            <div>
              第 {ordersResponse?.meta.page ?? 1} / {totalPages} 页，共 {ordersResponse?.meta.total ?? 0} 条
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  const nextPage = Math.max(1, page - 1);
                  setPage(nextPage);
                  loadOrders(nextPage);
                }}
                disabled={loading || page === 1}
                className="rounded-lg border border-slate-600 px-3 py-1 text-slate-200 disabled:opacity-50"
              >
                上一页
              </button>
              <button
                onClick={() => {
                  const nextPage = Math.min(totalPages, page + 1);
                  setPage(nextPage);
                  loadOrders(nextPage);
                }}
                disabled={loading || !ordersResponse?.meta.hasNext}
                className="rounded-lg border border-slate-600 px-3 py-1 text-slate-200 disabled:opacity-50"
              >
                下一页
              </button>
            </div>
          </div>
        )}
      </section>

      {selectedOrder && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 px-4 py-8">
          <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-semibold text-white">订单详情</h2>
              <button
                onClick={() => setSelectedOrder(null)}
                className="text-slate-400 hover:text-white text-sm"
              >
                关闭
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2 text-sm">
              <div>
                <p className="text-slate-400">订单号</p>
                <p className="font-mono text-slate-200 break-all">{selectedOrder.id}</p>
              </div>
              <div>
                <p className="text-slate-400">订单引用</p>
                <p className="font-mono text-slate-200 break-all">{selectedOrder.orderRef}</p>
              </div>
              <div>
                <p className="text-slate-400">保费 / 赔付</p>
                <p className="text-white">
                  {formatCurrency(selectedOrder.premium)} / {formatCurrency(selectedOrder.payout)} USDC
                </p>
              </div>
              <div>
                <p className="text-slate-400">创建时间</p>
                <p className="text-white">{formatDateTime(selectedOrder.createdAt)}</p>
              </div>
              <div>
                <p className="text-slate-400">产品 / 交易对</p>
                <p className="text-white">{selectedOrder.skuId}</p>
                <p className="text-slate-400">{selectedOrder.pair}</p>
              </div>
              <div>
                <p className="text-slate-400">状态</p>
                <span
                  className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${getStatusBadge(
                    selectedOrder.status
                  ).className}`}
                >
                  {getStatusBadge(selectedOrder.status).label}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 p-4">
              <h3 className="text-white font-semibold mb-2">最新支付</h3>
              {selectedOrder.latestPayment ? (
                <div className="text-sm space-y-1">
                  <div className="text-slate-300">
                    金额：{selectedOrder.latestPayment.amountUSDC.toFixed(4)} USDC
                  </div>
                  <div className="text-slate-300">
                    TxHash：{' '}
                    <span className="font-mono break-all">{selectedOrder.latestPayment.txHash}</span>
                  </div>
                  <div className="text-slate-400 text-xs">
                    状态：{selectedOrder.latestPayment.status} · 确认区块：{' '}
                    {selectedOrder.latestPayment.blockNumber ?? '--'}
                  </div>
                </div>
              ) : (
                <p className="text-slate-400 text-sm">暂无支付记录</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default OrderHistoryPage;
