import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchOrderHistory, type OrderHistoryItem } from '../services/order';
import { useWallet } from '../contexts/WalletContext';

/**
 * 订单历史页面组件
 * 显示用户的所有订单历史记录，支持搜索和筛选
 */
export function OrderHistoryPage() {
  // 钱包连接状态
  const { account, isConnected } = useWallet();
  const navigate = useNavigate();
  
  // 状态管理
  const [orders, setOrders] = useState<OrderHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // 监听钱包连接状态变化
  useEffect(() => {
    if (isConnected && account) {
      handleSearch();
    }
  }, [isConnected, account]);

  /**
   * 处理搜索操作
   * @param e 可选的事件对象
   */
  const handleSearch = async (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
    }
    
    // 验证钱包地址
    if (!account?.trim()) {
      setError('请先连接钱包');
      return;
    }
    
    setIsLoading(true);
    setError('');
    
    try {
      // 调用API获取订单历史
      const result = await fetchOrderHistory(account);
      setOrders(result);
    } catch (err: any) {
      console.error('获取订单失败:', err);
      setError(err.message || '获取订单失败');
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * 查看订单详情
   * @param orderId 订单ID
   */
  const handleViewOrder = (orderId: string) => {
    navigate(`/order/${orderId}`);
  };

  /**
   * 创建理赔申请
   * @param orderId 订单ID
   */
  const handleCreateClaim = (orderId: string) => {
    navigate(`/claim/${orderId}`);
  };

  /**
   * 格式化金额显示
   * @param amount 金额（分单位）
   * @returns 格式化后的金额字符串
   */
  const formatCurrency = (amount: number) => {
    return (amount / 100).toFixed(2);
  };

  /**
   * 格式化日期显示
   * @param dateString 日期字符串
   * @returns 格式化后的日期字符串
   */
  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('zh-CN');
  };

  /**
   * 根据状态获取对应的颜色样式
   * @param status 订单状态
   * @returns Tailwind CSS类名
   */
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

  /**
   * 获取状态对应的中文文本
   * @param status 订单状态
   * @returns 中文状态文本
   */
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

  /**
   * 检查是否可以创建理赔
   * @param status 订单状态
   * @returns 是否可以创建理赔
   */
  const canCreateClaim = (status: string) => {
    return status === 'liquidated' || status === 'active';
  };

  // 过滤和搜索订单
  const filteredOrders = orders.filter(order => {
    const matchesStatus = filterStatus === 'all' || order.status === filterStatus;
    const matchesSearch = searchTerm === '' || 
      order.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.orderRef.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.pair.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <h1 className="text-4xl font-bold text-white mb-6">订单管理</h1>
      
      {/* 搜索和筛选区域 */}
      <div className="bg-slate-800 rounded-lg p-6 mb-8">
        <div className="flex flex-col md:flex-row gap-4 mb-4">
          <div className="flex-1">
            <input 
              type="text" 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="搜索订单号、交易对或订单引用..."
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-md text-white"
            />
          </div>
          <div>
            <select 
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-2 bg-slate-700 border border-slate-600 rounded-md text-white"
            >
              <option value="all">全部状态</option>
              <option value="active">生效中</option>
              <option value="created">已创建</option>
              <option value="pending">待处理</option>
              <option value="expired">已过期</option>
              <option value="liquidated">已爆仓</option>
              <option value="claimed">已理赔</option>
              <option value="paid">已赔付</option>
            </select>
          </div>
          <button 
            onClick={handleSearch}
            disabled={isLoading}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 text-white font-bold py-2 px-6 rounded transition-colors"
          >
            {isLoading ? '搜索中...' : '刷新'}
          </button>
        </div>
        
        {/* 钱包连接状态提示 */}
        {!isConnected ? (
          <div className="p-4 bg-yellow-900 text-yellow-200 rounded-lg">
            请先连接钱包以查看订单历史
          </div>
        ) : (
          <div className="text-slate-300">
            钱包地址: <span className="font-mono text-blue-400">{account}</span>
          </div>
        )}
        
        {/* 错误信息显示 */}
        {error && (
          <div className="mt-4 p-4 bg-red-900 text-red-200 rounded-lg">
            {error}
          </div>
        )}
      </div>
      
      {/* 订单统计 */}
      {orders.length > 0 && (
        <div className="bg-slate-800 rounded-lg p-4 mb-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
            <div className="bg-slate-700 rounded-lg p-3">
              <div className="text-2xl font-bold text-white">{orders.length}</div>
              <div className="text-slate-300 text-sm">总订单数</div>
            </div>
            <div className="bg-slate-700 rounded-lg p-3">
              <div className="text-2xl font-bold text-green-400">
                {orders.filter(o => o.status === 'active').length}
              </div>
              <div className="text-slate-300 text-sm">生效中</div>
            </div>
            <div className="bg-slate-700 rounded-lg p-3">
              <div className="text-2xl font-bold text-red-400">
                {orders.filter(o => o.status === 'liquidated').length}
              </div>
              <div className="text-slate-300 text-sm">已爆仓</div>
            </div>
            <div className="bg-slate-700 rounded-lg p-3">
              <div className="text-2xl font-bold text-purple-400">
                {orders.filter(o => o.status === 'paid').length}
              </div>
              <div className="text-slate-300 text-sm">已赔付</div>
            </div>
          </div>
        </div>
      )}
      
      {/* 订单列表 */}
      {filteredOrders.length > 0 ? (
        <div className="bg-slate-800 rounded-lg p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-2xl font-semibold text-white">订单列表</h2>
            <span className="text-slate-300">
              共 {filteredOrders.length} 个订单
            </span>
          </div>
          
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-700">
              <thead>
                <tr>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300 uppercase tracking-wider">订单信息</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300 uppercase tracking-wider">交易信息</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300 uppercase tracking-wider">费用信息</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300 uppercase tracking-wider">状态</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300 uppercase tracking-wider">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700">
                {filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-750 transition-colors">
                    <td className="px-4 py-4">
                      <div>
                        <div className="text-sm font-medium text-white font-mono">
                          {order.id.substring(0, 8)}...
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          {formatDate(order.createdAt)}
                        </div>
                        <div className="text-xs text-slate-400">
                          引用: {order.orderRef}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <div>
                        <div className="text-sm text-slate-300">{order.exchange.toUpperCase()}</div>
                        <div className="text-sm font-medium text-white">{order.pair}</div>
                        <div className="text-xs text-slate-400">{order.skuId}</div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <div>
                        <div className="text-sm text-slate-300">保费: <span className="text-white">${formatCurrency(order.premium)}</span></div>
                        <div className="text-sm text-slate-300">赔付: <span className="text-green-400">${formatCurrency(order.payout)}</span></div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <span className={`px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(order.status)}`}>
                        {getStatusText(order.status)}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex space-x-2">
                        <button
                          onClick={() => handleViewOrder(order.id)}
                          className="text-blue-400 hover:text-blue-300 text-sm font-medium"
                        >
                          查看详情
                        </button>
                        {canCreateClaim(order.status) && (
                          <button
                            onClick={() => handleCreateClaim(order.id)}
                            className="text-red-400 hover:text-red-300 text-sm font-medium"
                          >
                            申请理赔
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : !isLoading && isConnected ? (
        <div className="bg-slate-800 rounded-lg p-8 text-center">
          <div className="text-6xl mb-4">📋</div>
          <h3 className="text-xl font-semibold text-white mb-2">暂无订单</h3>
          <p className="text-slate-300 mb-4">
            您还没有创建任何保险订单，或者当前筛选条件下没有匹配的订单。
          </p>
          <button
            onClick={() => navigate('/create-order')}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-6 rounded transition-colors"
          >
            创建新订单
          </button>
        </div>
      ) : null}
    </div>
  );
}