import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useWallet } from '../contexts/WalletContext';
import { fetchOrderHistory, type OrderHistoryItem } from '../services/order';
import { createClaim, type ClaimPayload, type ClaimResponse } from '../services/claim';

export function LiquidationClaimPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { account, isConnected } = useWallet();
  const navigate = useNavigate();
  const [order, setOrder] = useState<OrderHistoryItem | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  
  // 表单状态
  const [evidenceHash, setEvidenceHash] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [claimReason, setClaimReason] = useState('position_liquidated');
  const [liquidationPrice, setLiquidationPrice] = useState('');
  const [liquidationTime, setLiquidationTime] = useState('');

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
        // 设置默认的爆仓时间（当前时间）
        setLiquidationTime(new Date().toISOString().slice(0, 16));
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

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setEvidenceFile(file);
      // 生成简单的文件哈希（实际应用中应该使用更安全的哈希算法）
      const reader = new FileReader();
      reader.onload = (e) => {
        const content = e.target?.result as string;
        const hash = btoa(content).substring(0, 32);
        setEvidenceHash(`file_hash_${hash}`);
      };
      reader.readAsText(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!order || !account) {
      setError('订单信息不完整');
      return;
    }
    
    if (!evidenceHash && !evidenceFile) {
      setError('请上传爆仓证据文件');
      return;
    }
    
    if (!liquidationPrice || !liquidationTime) {
      setError('请填写爆仓价格和时间');
      return;
    }
    
    setIsSubmitting(true);
    setError('');
    setSuccess('');
    
    try {
      const claimPayload: ClaimPayload = {
        orderId: order.id,
        wallet: account,
        evidenceHash: evidenceHash || `manual_${Date.now()}`,
        reason: claimReason
      };
      
      const result: ClaimResponse = await createClaim(claimPayload);
      
      if (result.claimId) {
        setSuccess('理赔申请提交成功！理赔ID: ' + result.claimId);
        // 清空表单
        setEvidenceHash('');
        setEvidenceFile(null);
        setLiquidationPrice('');
        setLiquidationTime(new Date().toISOString().slice(0, 16));
        
        // 3秒后跳转到订单详情页面
        setTimeout(() => {
          navigate(`/order/${order.id}`);
        }, 3000);
      } else {
        setError('理赔申请提交失败，请稍后重试');
      }
    } catch (err: any) {
      console.error('提交理赔申请失败:', err);
      setError(err.message || '提交理赔申请失败');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatCurrency = (amount: number) => {
    return (amount / 100).toFixed(2);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('zh-CN');
  };

  if (!isConnected) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="bg-slate-800 rounded-lg p-8 text-center">
          <div className="text-6xl mb-4">🔐</div>
          <h3 className="text-xl font-semibold text-white mb-2">请连接钱包</h3>
          <p className="text-slate-300 mb-4">
            请先连接钱包以提交理赔申请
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
          <p className="text-slate-300">加载订单信息中...</p>
        </div>
      </div>
    );
  }

  if (error && !order) {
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
        <h1 className="text-4xl font-bold text-white">爆仓理赔申请</h1>
        <button
          onClick={() => navigate(`/order/${order.id}`)}
          className="bg-slate-700 hover:bg-slate-600 text-white font-bold py-2 px-4 rounded transition-colors"
        >
          返回订单详情
        </button>
      </div>

      {/* 订单信息卡片 */}
      <div className="bg-slate-800 rounded-lg p-6 mb-6">
        <h2 className="text-2xl font-semibold text-white mb-4">订单信息</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <div className="space-y-2">
              <div>
                <span className="text-slate-400">订单ID:</span>
                <span className="text-white font-mono ml-2">{order.id}</span>
              </div>
              <div>
                <span className="text-slate-400">交易所:</span>
                <span className="text-white ml-2">{order.exchange.toUpperCase()}</span>
              </div>
              <div>
                <span className="text-slate-400">交易对:</span>
                <span className="text-white ml-2">{order.pair}</span>
              </div>
            </div>
          </div>
          <div>
            <div className="space-y-2">
              <div>
                <span className="text-slate-400">保费:</span>
                <span className="text-white ml-2">${formatCurrency(order.premium)}</span>
              </div>
              <div>
                <span className="text-slate-400">赔付金额:</span>
                <span className="text-green-400 ml-2">${formatCurrency(order.payout)}</span>
              </div>
              <div>
                <span className="text-slate-400">创建时间:</span>
                <span className="text-white ml-2">{formatDate(order.createdAt)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 理赔申请表单 */}
      <div className="bg-slate-800 rounded-lg p-6">
        <h2 className="text-2xl font-semibold text-white mb-4">理赔申请信息</h2>
        
        {success && (
          <div className="bg-green-900 text-green-200 p-4 rounded-lg mb-6">
            <div className="flex items-center">
              <div className="text-2xl mr-2">✅</div>
              <div>
                <h4 className="font-semibold">申请成功</h4>
                <p>{success}</p>
                <p className="text-sm mt-2">3秒后自动跳转到订单详情页面...</p>
              </div>
            </div>
          </div>
        )}
        
        {error && (
          <div className="bg-red-900 text-red-200 p-4 rounded-lg mb-6">
            <div className="flex items-center">
              <div className="text-2xl mr-2">❌</div>
              <div>
                <h4 className="font-semibold">申请失败</h4>
                <p>{error}</p>
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* 爆仓证据上传 */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              爆仓证据文件
            </label>
            <div className="border-2 border-dashed border-slate-600 rounded-lg p-6 text-center">
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.pdf,.txt"
                onChange={handleFileUpload}
                className="hidden"
                id="evidence-file"
              />
              <label htmlFor="evidence-file" className="cursor-pointer">
                <div className="text-4xl mb-2">📎</div>
                <p className="text-slate-300">
                  {evidenceFile ? evidenceFile.name : '点击选择文件或拖拽文件到这里'}
                </p>
                <p className="text-slate-500 text-sm mt-1">
                  支持 JPG, PNG, PDF, TXT 格式，最大 10MB
                </p>
              </label>
            </div>
            {evidenceHash && (
              <p className="text-slate-400 text-sm mt-2">
                文件哈希: <span className="font-mono">{evidenceHash}</span>
              </p>
            )}
          </div>

          {/* 理赔原因 */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              理赔原因
            </label>
            <select
              value={claimReason}
              onChange={(e) => setClaimReason(e.target.value)}
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-md text-white"
            >
              <option value="position_liquidated">仓位爆仓</option>
              <option value="margin_call">保证金追缴</option>
              <option value="forced_liquidation">强制平仓</option>
              <option value="other">其他原因</option>
            </select>
          </div>

          {/* 爆仓价格 */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              爆仓价格
            </label>
            <input
              type="number"
              step="0.01"
              value={liquidationPrice}
              onChange={(e) => setLiquidationPrice(e.target.value)}
              placeholder="请输入爆仓时的价格"
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-md text-white"
              required
            />
          </div>

          {/* 爆仓时间 */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              爆仓时间
            </label>
            <input
              type="datetime-local"
              value={liquidationTime}
              onChange={(e) => setLiquidationTime(e.target.value)}
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-md text-white"
              required
            />
          </div>

          {/* 提交按钮 */}
          <div className="flex gap-4">
            <button
              type="submit"
              disabled={isSubmitting}
              className="bg-red-600 hover:bg-red-700 disabled:bg-red-800 text-white font-bold py-3 px-8 rounded transition-colors flex-1"
            >
              {isSubmitting ? (
                <>
                  <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></div>
                  提交中...
                </>
              ) : (
                '提交理赔申请'
              )}
            </button>
            
            <button
              type="button"
              onClick={() => navigate(`/order/${order.id}`)}
              className="bg-slate-700 hover:bg-slate-600 text-white font-bold py-3 px-8 rounded transition-colors"
            >
              取消
            </button>
          </div>
        </form>

        {/* 说明信息 */}
        <div className="mt-8 p-4 bg-slate-700 rounded-lg">
          <h3 className="font-semibold text-white mb-2">理赔申请说明</h3>
          <ul className="text-slate-300 space-y-1 text-sm">
            <li>• 请提供准确的爆仓证据，如交易所截图、交易记录等</li>
            <li>• 证据文件将生成哈希值并上链存储，确保不可篡改</li>
            <li>• 理赔申请提交后，管理员将在24小时内审核</li>
            <li>• 审核通过后，赔付金额将自动转入您的钱包</li>
            <li>• 如有疑问，请联系客服 support@liqpass.com</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
