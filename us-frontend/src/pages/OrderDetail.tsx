import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useWallet } from '../contexts/WalletContext';
import { fetchOrderHistory, type OrderHistoryItem } from '../services/order';

export function OrderDetailPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { account, isConnected } = useWallet();
  const navigate = useNavigate();
  const [order, setOrder] = useState<OrderHistoryItem | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (orderId && isConnected && account) {
      fetchOrderDetail();
    }
  }, [orderId, isConnected, account]);

  const fetchOrderDetail = async () => {
    if (!orderId || !account) return;
    
    setIsLoading(true);
    setError('');
    
    try {
      const ordersResponse = await fetchOrderHistory({ wallet: account, pageSize: 100 });
      const foundOrder = ordersResponse.items.find(o => o.id === orderId);
      
      if (foundOrder) {
        setOrder(foundOrder);
      } else {
        setError('订单不存在或无权访问');
      }
    } catch (err: any) {
      console.error('获取订单详情失败:', err);
      setError(err.message || '获取订单详情失败');
    } finally {
      setIsLoading(false);
    }
  };

  const formatCurrency = (amount: number) => {
    return (amount / 100).toFixed(2);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('zh-CN');
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-900 text-green-200';
      case 'created':
        return 'bg-blue-900 text-blue-200';
      case 'pending':
        return 'bg-yellow-900 text-yellow-200';
      case 'expired':
        return 'bg-gray-900 text-gray-200';
      case 'liquidated':
        return 'bg-red-900 text-red-200';
      case 'claimed':
        return 'bg-purple-900 text-purple-200';
      case 'paid':
        return 'bg-green-900 text-green-200';
      default:
        return 'bg-slate-700 text-slate-300';
    }
  };

  const getStatusText = (status: string) => {
    const statusMap: Record<string, string> = {
      'active': '生效中',
      'created': '已创建',
      'pending': '待处理',
      'expired': '已过期',
      'liquidated': '已爆仓',
      'claimed': '已理赔',
      'paid': '已赔付'
    };
    return statusMap[status] || status;
  };

  const canCreateClaim = (status: string) => {
    return status === 'liquidated' || status === 'active';
  };

  if (!isConnected) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="bg-slate-800 rounded-lg p-8 text-center">
          <div className="text-6xl mb-4">🔐</div>
          <h3 className="text-xl font-semibold text-white mb-2">请连接钱包</h3>
          <p className="text-slate-300 mb-4">
            请先连接钱包以查看订单详情
          </p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="bg-slate-800 rounded-lg p-8 text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
          <p className="text-slate-300">加载订单详情中...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="bg-slate-800 rounded-lg p-8 text-center">
          <div className="text-6xl mb-4">❌</div>
          <h3 className="text-xl font-semibold text-white mb-2">加载失败</h3>
          <p className="text-slate-300 mb-4">{error}</p>
          <button
            onClick={() => navigate('/orders')}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-6 rounded transition-colors"
          >
            返回订单列表
          </button>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="bg-slate-800 rounded-lg p-8 text-center">
          <div className="text-6xl mb-4">📄</div>
          <h3 className="text-xl font-semibold text-white mb-2">订单不存在</h3>
          <p className="text-slate-300 mb-4">
            找不到指定的订单，请检查订单ID是否正确
          </p>
          <button
            onClick={() => navigate('/orders')}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-6 rounded transition-colors"
          >
            返回订单列表
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {/* 页面头部 */}
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-4xl font-bold text-white">订单详情</h1>
        <button
          onClick={() => navigate('/orders')}
          className="bg-slate-700 hover:bg-slate-600 text-white font-bold py-2 px-4 rounded transition-colors"
        >
          返回列表
        </button>
      </div>

      {/* 订单基本信息卡片 */}
      <div className="bg-slate-800 rounded-lg p-6 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <h3 className="text-lg font-semibold text-white mb-2">订单信息</h3>
            <div className="space-y-2">
              <div>
                <span className="text-slate-400">订单ID:</span>
                <span className="text-white font-mono ml-2">{order.id}</span>
              </div>
              <div>
                <span className="text-slate-400">订单引用:</span>
                <span className="text-white ml-2">{order.orderRef}</span>
              </div>
              <div>
                <span className="text-slate-400">创建时间:</span>
                <span className="text-white ml-2">{formatDate(order.createdAt)}</span>
              </div>
            </div>
          </div>
          
          <div>
            <h3 className="text-lg font-semibold text-white mb-2">交易信息</h3>
            <div className="space-y-2">
              <div>
                <span className="text-slate-400">交易所:</span>
                <span className="text-white ml-2">{order.exchange.toUpperCase()}</span>
              </div>
              <div>
                <span className="text-slate-400">交易对:</span>
                <span className="text-white ml-2">{order.pair}</span>
              </div>
              <div>
                <span className="text-slate-400">产品ID:</span>
                <span className="text-white ml-2">{order.skuId}</span>
              </div>
            </div>
          </div>
          
          <div>
            <h3 className="text-lg font-semibold text-white mb-2">状态信息</h3>
            <div className="space-y-2">
              <div>
                <span className="text-slate-400">状态:</span>
                <span className={`ml-2 px-3 py-1 rounded-full text-sm font-medium ${getStatusColor(order.status)}`}>
                  {getStatusText(order.status)}
                </span>
              </div>
              <div>
                <span className="text-slate-400">钱包地址:</span>
                <span className="text-blue-400 font-mono ml-2 text-sm">{account}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 费用信息卡片 */}
      <div className="bg-slate-800 rounded-lg p-6 mb-6">
        <h3 className="text-lg font-semibold text-white mb-4">费用信息</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-slate-700 rounded-lg p-4">
            <div className="text-center">
              <div className="text-2xl font-bold text-blue-400">${formatCurrency(order.premium)}</div>
              <div className="text-slate-300">保费金额</div>
            </div>
          </div>
          <div className="bg-slate-700 rounded-lg p-4">
            <div className="text-center">
              <div className="text-2xl font-bold text-green-400">${formatCurrency(order.payout)}</div>
              <div className="text-slate-300">赔付金额</div>
            </div>
          </div>
        </div>
      </div>

      {/* 操作按钮 */}
      <div className="bg-slate-800 rounded-lg p-6">
        <h3 className="text-lg font-semibold text-white mb-4">操作</h3>
        <div className="flex flex-wrap gap-4">
          <button
            onClick={() => navigate('/orders')}
            className="bg-slate-700 hover:bg-slate-600 text-white font-bold py-2 px-6 rounded transition-colors"
          >
            查看所有订单
          </button>
          
          {canCreateClaim(order.status) && (
            <button
              onClick={() => navigate(`/claim/${order.id}`)}
              className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-6 rounded transition-colors"
            >
              申请理赔
            </button>
          )}
          
          <button
            onClick={() => navigate('/create-order')}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-6 rounded transition-colors"
          >
            创建新订单
          </button>
        </div>
      </div>

      {/* 状态说明 */}
      <div className="bg-slate-800 rounded-lg p-6 mt-6">
        <h3 className="text-lg font-semibold text-white mb-4">状态说明</h3>
        <div className="text-slate-300 space-y-2">
          <p><strong>已创建:</strong> 订单已创建，等待支付确认</p>
          <p><strong>生效中:</strong> 订单已支付，保险生效中</p>
          <p><strong>已爆仓:</strong> 检测到爆仓事件，可申请理赔</p>
          <p><strong>已理赔:</strong> 理赔申请已提交，等待处理</p>
          <p><strong>已赔付:</strong> 理赔已通过，赔付完成</p>
          <p><strong>已过期:</strong> 订单已过期，保险失效</p>
        </div>
      </div>
    </div>
  );
}
