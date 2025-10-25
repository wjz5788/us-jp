import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useWallet } from '../contexts/WalletContext';

interface PaymentSuccessData {
  orderId: string;
  transactionHash: string;
  premium: number;
  payout: number;
  skuId: string;
  exchange: string;
  pair: string;
  orderRef: string;
  status: string;
  createdAt: string;
}

export function PaymentSuccessPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { account } = useWallet();
  
  const [paymentData, setPaymentData] = useState<PaymentSuccessData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // 从路由状态或URL参数中获取付款数据
    const stateData = location.state as PaymentSuccessData;
    
    if (stateData) {
      setPaymentData(stateData);
      setIsLoading(false);
    } else {
      // 如果没有状态数据，尝试从URL参数获取
      const searchParams = new URLSearchParams(location.search);
      const orderId = searchParams.get('orderId');
      
      if (orderId) {
        // 模拟从API获取订单详情
        setTimeout(() => {
          setPaymentData({
            orderId,
            transactionHash: '0x' + Math.random().toString(16).substring(2, 66),
            premium: 5000,
            payout: 100000,
            skuId: 'DAY_24H_FIXED',
            exchange: 'binance',
            pair: 'BTCUSDT',
            orderRef: 'BINANCE_ORDER_' + Math.random().toString(36).substring(2, 8),
            status: 'active',
            createdAt: new Date().toISOString()
          });
          setIsLoading(false);
        }, 1000);
      } else {
        setIsLoading(false);
      }
    }
  }, [location]);

  const formatCurrency = (amount: number) => {
    return (amount / 100).toFixed(2);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('zh-CN');
  };

  const handleViewOrder = () => {
    if (paymentData) {
      navigate(`/order/${paymentData.orderId}`);
    }
  };

  const handleViewOrders = () => {
    navigate('/orders');
  };

  const handleBackToHome = () => {
    navigate('/');
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-blue-500 mx-auto mb-4"></div>
          <p className="text-white text-lg">加载付款信息...</p>
        </div>
      </div>
    );
  }

  if (!paymentData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 flex items-center justify-center">
        <div className="max-w-md w-full bg-slate-800 rounded-lg p-8 text-center">
          <div className="text-red-500 text-6xl mb-4">❌</div>
          <h1 className="text-2xl font-bold text-white mb-4">付款信息未找到</h1>
          <p className="text-slate-300 mb-6">
            无法找到付款信息，请检查链接或返回首页重新操作。
          </p>
          <button
            onClick={handleBackToHome}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-lg transition-colors"
          >
            返回首页
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 to-slate-800 py-8">
      <div className="max-w-4xl mx-auto px-4">
        {/* 成功头部 */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-green-500 rounded-full mb-4">
            <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-4xl font-bold text-white mb-2">付款成功！</h1>
          <p className="text-slate-300 text-lg">您的保险订单已成功创建</p>
        </div>

        {/* 订单信息卡片 */}
        <div className="bg-slate-800 rounded-lg p-6 mb-6">
          <h2 className="text-2xl font-semibold text-white mb-4">订单信息</h2>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-lg font-medium text-slate-300 mb-3">基本信息</h3>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400">订单号：</span>
                  <span className="text-white font-mono">{paymentData.orderId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">交易所：</span>
                  <span className="text-white">{paymentData.exchange.toUpperCase()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">交易对：</span>
                  <span className="text-white">{paymentData.pair}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">订单引用：</span>
                  <span className="text-white font-mono">{paymentData.orderRef}</span>
                </div>
              </div>
            </div>
            
            <div>
              <h3 className="text-lg font-medium text-slate-300 mb-3">费用信息</h3>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400">保费：</span>
                  <span className="text-white">${formatCurrency(paymentData.premium)} USDC</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">赔付金额：</span>
                  <span className="text-white">${formatCurrency(paymentData.payout)} USDC</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">状态：</span>
                  <span className="text-green-400 font-medium">{paymentData.status}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">创建时间：</span>
                  <span className="text-white">{formatDate(paymentData.createdAt)}</span>
                </div>
              </div>
            </div>
          </div>
          
          {/* 交易哈希 */}
          <div className="mt-4 p-4 bg-slate-700 rounded-lg">
            <div className="flex justify-between items-center">
              <span className="text-slate-300">交易哈希：</span>
              <div className="flex items-center space-x-2">
                <span className="text-blue-400 font-mono text-sm">
                  {paymentData.transactionHash.substring(0, 20)}...
                </span>
                <button 
                  onClick={() => navigator.clipboard.writeText(paymentData.transactionHash)}
                  className="text-slate-400 hover:text-white transition-colors"
                  title="复制交易哈希"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 下一步操作 */}
        <div className="bg-slate-800 rounded-lg p-6 mb-6">
          <h2 className="text-2xl font-semibold text-white mb-4">下一步操作</h2>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              onClick={handleViewOrder}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-4 rounded-lg transition-colors flex items-center justify-center space-x-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <span>查看订单详情</span>
            </button>
            
            <button
              onClick={handleViewOrders}
              className="bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-4 rounded-lg transition-colors flex items-center justify-center space-x-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
              <span>查看所有订单</span>
            </button>
            
            <button
              onClick={handleBackToHome}
              className="bg-slate-600 hover:bg-slate-700 text-white font-bold py-3 px-4 rounded-lg transition-colors flex items-center justify-center space-x-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
              <span>返回首页</span>
            </button>
          </div>
        </div>

        {/* 保险说明 */}
        <div className="bg-slate-800 rounded-lg p-6">
          <h2 className="text-2xl font-semibold text-white mb-4">保险说明</h2>
          
          <div className="space-y-4 text-slate-300">
            <div className="flex items-start space-x-3">
              <div className="w-6 h-6 bg-blue-500 rounded-full flex items-center justify-center flex-shrink-0 mt-1">
                <span className="text-white text-sm font-bold">1</span>
              </div>
              <div>
                <h3 className="font-medium text-white">保险生效</h3>
                <p>您的保险订单已生效，将在指定时间内提供保障。</p>
              </div>
            </div>
            
            <div className="flex items-start space-x-3">
              <div className="w-6 h-6 bg-blue-500 rounded-full flex items-center justify-center flex-shrink-0 mt-1">
                <span className="text-white text-sm font-bold">2</span>
              </div>
              <div>
                <h3 className="font-medium text-white">理赔条件</h3>
                <p>如果您的杠杆交易发生爆仓，可以提交理赔申请。</p>
              </div>
            </div>
            
            <div className="flex items-start space-x-3">
              <div className="w-6 h-6 bg-blue-500 rounded-full flex items-center justify-center flex-shrink-0 mt-1">
                <span className="text-white text-sm font-bold">3</span>
              </div>
              <div>
                <h3 className="font-medium text-white">理赔流程</h3>
                <p>在订单详情页面可以提交理赔申请，需要提供爆仓证据。</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}