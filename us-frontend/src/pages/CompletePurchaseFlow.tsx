import React, { useState, useEffect } from 'react';
import { useWallet } from '../contexts/WalletContext';
import { getSkus, type Sku } from '../services/catalog';
import { createOrder, type OrderPayload, type OrderResponse } from '../services/order';
import { createUSDCPaymentService, type PaymentResult } from '../services/usdcPayment';

const ENABLE_TEST_PREMIUM_OVERRIDE = import.meta.env.VITE_ENABLE_TEST_PREMIUM_OVERRIDE === 'true';

/**
 * 完整购买流程测试页面
 * 功能：产品选择 → 订单创建 → USDC支付 → 支付确认 → 订单状态查询
 */
export function CompletePurchaseFlowPage() {
  const { account, isConnected, connectWallet, ethereumProvider } = useWallet();
  
  // 状态管理
  const [skus, setSkus] = useState<Sku[]>([]);
  const [selectedSku, setSelectedSku] = useState<Sku | null>(null);
  const [orderRef, setOrderRef] = useState('');
  const [exchange, setExchange] = useState('binance');
  const [pair, setPair] = useState('BTCUSDT');
  const [loading, setLoading] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  const [orderResult, setOrderResult] = useState<OrderResponse | null>(null);
  const [paymentResult, setPaymentResult] = useState<PaymentResult | null>(null);
  const [error, setError] = useState('');
  const [testPremiumUSDC, setTestPremiumUSDC] = useState('');
  const [paymentAmountUSDC, setPaymentAmountUSDC] = useState<number | null>(null);

  // 加载产品列表
  useEffect(() => {
    loadProducts();
  }, []);

  const loadProducts = async () => {
    try {
      setLoading(true);
      const products = await getSkus();
      setSkus(products);
      if (products.length > 0) {
        setSelectedSku(products[0]);
      }
    } catch (err) {
      console.error('加载产品失败:', err);
      setError('无法加载产品列表，请检查后端服务');
    } finally {
      setLoading(false);
    }
  };

  // 生成随机订单引用
  const generateOrderRef = () => {
    const ref = `ORDER_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    setOrderRef(ref);
    return ref;
  };

  // 步骤1：连接钱包
  const handleConnectWallet = async () => {
    try {
      await connectWallet();
      setCurrentStep(2);
    } catch (err) {
      setError('钱包连接失败: ' + (err as Error).message);
    }
  };

  // 步骤2：创建订单
  const handleCreateOrder = async () => {
    if (!selectedSku || !account) {
      setError('请选择产品和确保钱包已连接');
      return;
    }

    try {
      setLoading(true);
      setError('');
      const basePremiumUSDC = selectedSku.premium / 100;
      const overridePremiumRaw = ENABLE_TEST_PREMIUM_OVERRIDE ? Number.parseFloat(testPremiumUSDC) : NaN;
      const overridePremiumUSDC =
        ENABLE_TEST_PREMIUM_OVERRIDE && Number.isFinite(overridePremiumRaw) && overridePremiumRaw > 0
          ? Number(overridePremiumRaw.toFixed(6))
          : undefined;
      const premiumForPaymentUSDC = overridePremiumUSDC ?? basePremiumUSDC;
      
      const orderPayload: OrderPayload = {
        skuId: selectedSku.id,
        exchange: exchange,
        pair: pair,
        orderRef: orderRef || generateOrderRef(),
        wallet: account,
        premium: selectedSku.premium,
        payout: selectedSku.payout,
        paymentMethod: 'usdc'
      };
      if (overridePremiumUSDC !== undefined) {
        orderPayload.testPremiumUSDC = premiumForPaymentUSDC;
      }

      const result = await createOrder(orderPayload);
      setOrderResult(result);
       setPaymentAmountUSDC(premiumForPaymentUSDC);
      setCurrentStep(3);
      console.log('订单创建成功:', result);
    } catch (err) {
      console.error('订单创建失败:', err);
      setError('订单创建失败: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  // 步骤3：USDC支付
  const handleUSDCTransfer = async () => {
    if (!orderResult || !selectedSku || !ethereumProvider) {
      setError('订单信息或钱包连接缺失');
      return;
    }

    try {
      setLoading(true);
      setError('');

      const paymentService = createUSDCPaymentService(ethereumProvider);
      const amountToPay = paymentAmountUSDC ?? (selectedSku.premium / 100);
      const result = await paymentService.smartPayment(
        amountToPay,
        orderResult.orderId
      );

      setPaymentResult(result);
      setCurrentStep(4);
      console.log('USDC支付成功:', result);
    } catch (err) {
      console.error('USDC支付失败:', err);
      setError('USDC支付失败: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  // 步骤4：确认支付
  const handleConfirmPayment = async () => {
    if (!orderResult || !paymentResult) {
      setError('订单或支付信息缺失');
      return;
    }

    try {
      setLoading(true);
      setError('');

      // 这里应该调用确认支付接口
      // 由于是模拟流程，我们直接显示成功
      setCurrentStep(5);
      console.log('支付确认成功');
    } catch (err) {
      console.error('支付确认失败:', err);
      setError('支付确认失败: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  // 重置流程
  const handleReset = () => {
    setCurrentStep(1);
    setOrderResult(null);
    setPaymentResult(null);
    setError('');
    setOrderRef('');
    setPaymentAmountUSDC(null);
    if (ENABLE_TEST_PREMIUM_OVERRIDE) {
      setTestPremiumUSDC('');
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-6 bg-slate-900 text-white rounded-lg">
      <h1 className="text-3xl font-bold mb-6">完整购买流程测试</h1>
      
      {/* 错误显示 */}
      {error && (
        <div className="bg-red-900/50 border border-red-700 rounded-lg p-4 mb-6">
          <div className="flex items-center">
            <div className="text-red-400 mr-2">❌</div>
            <span className="text-red-300">{error}</span>
          </div>
        </div>
      )}

      {/* 进度指示器 */}
      <div className="flex justify-between mb-8 relative">
        {[1, 2, 3, 4, 5].map((step) => (
          <div key={step} className="flex flex-col items-center">
            <div 
              className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold ${
                currentStep >= step 
                  ? 'bg-blue-600 text-white' 
                  : 'bg-slate-700 text-slate-400'
              }`}
            >
              {step}
            </div>
            <div className="mt-2 text-xs text-slate-400">
              {step === 1 && '连接钱包'}
              {step === 2 && '创建订单'}
              {step === 3 && 'USDC支付'}
              {step === 4 && '确认支付'}
              {step === 5 && '完成'}
            </div>
          </div>
        ))}
        <div className="absolute top-5 left-0 right-0 h-0.5 bg-slate-700 -z-10"></div>
      </div>

      {/* 步骤1：连接钱包 */}
      {currentStep === 1 && (
        <div className="bg-slate-800 rounded-lg p-6">
          <h2 className="text-2xl font-semibold mb-4">步骤1: 连接钱包</h2>
          <p className="text-slate-300 mb-4">请连接您的MetaMask钱包以开始购买流程</p>
          
          {!isConnected ? (
            <button
              onClick={handleConnectWallet}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-lg transition-colors"
            >
              连接钱包
            </button>
          ) : (
            <div className="bg-green-900/50 border border-green-700 rounded-lg p-4">
              <div className="flex items-center">
                <div className="text-green-400 mr-2">✓</div>
                <span className="text-green-300">钱包已连接: {account}</span>
              </div>
              <button
                onClick={() => setCurrentStep(2)}
                className="mt-4 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded transition-colors"
              >
                继续下一步
              </button>
            </div>
          )}
        </div>
      )}

      {/* 步骤2：选择产品和创建订单 */}
      {currentStep === 2 && (
        <div className="bg-slate-800 rounded-lg p-6">
          <h2 className="text-2xl font-semibold mb-4">步骤2: 选择产品和创建订单</h2>
          
          {/* 产品选择 */}
          <div className="mb-6">
            <label className="block text-slate-300 mb-2">选择保险产品:</label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {skus.map((sku) => (
                <div 
                  key={sku.id}
                  className={`p-4 rounded-lg border cursor-pointer transition-colors ${
                    selectedSku?.id === sku.id 
                      ? 'border-blue-500 bg-blue-900/20' 
                      : 'border-slate-600 bg-slate-700/50 hover:border-slate-500'
                  }`}
                  onClick={() => setSelectedSku(sku)}
                >
                  <div className="flex justify-between items-center mb-2">
                    <h3 className="font-semibold">{sku.title}</h3>
                    <span className="text-xs bg-slate-600 px-2 py-1 rounded">{sku.exchange}</span>
                  </div>
                  <div className="text-sm text-slate-300">
                    <div>保费: ${(sku.premium / 100).toFixed(2)}</div>
                    <div>保额: ${(sku.payout / 100).toFixed(2)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 交易信息 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <div>
              <label className="block text-slate-300 mb-2">交易所:</label>
              <select 
                value={exchange}
                onChange={(e) => setExchange(e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white"
              >
                <option value="binance">Binance</option>
                <option value="okx">OKX</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-300 mb-2">交易对:</label>
              <input 
                type="text" 
                value={pair}
                onChange={(e) => setPair(e.target.value.toUpperCase())}
                placeholder="BTCUSDT"
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white"
              />
            </div>
          </div>

          {/* 订单引用 */}
          <div className="mb-6">
            <label className="block text-slate-300 mb-2">订单引用:</label>
            <div className="flex gap-2">
              <input 
                type="text" 
                value={orderRef}
                onChange={(e) => setOrderRef(e.target.value)}
                placeholder="自动生成订单引用"
                className="flex-1 bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white"
              />
              <button 
                onClick={generateOrderRef}
                className="bg-slate-600 hover:bg-slate-500 text-white px-4 py-2 rounded-lg transition-colors"
              >
                生成
              </button>
            </div>
          </div>

          {ENABLE_TEST_PREMIUM_OVERRIDE && (
            <div className="mb-6">
              <label className="block text-slate-300 mb-2">测试保费（USDC）:</label>
              <input
                type="number"
                min="0.000001"
                step="0.000001"
                value={testPremiumUSDC}
                onChange={(e) => setTestPremiumUSDC(e.target.value)}
                placeholder="例如：0.01（留空则使用SKU价格）"
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white"
              />
              <p className="text-xs text-slate-400 mt-1">
                仅用于内部联调，输入小额USDC即可覆盖链上支付金额，订单仍会记录SKU信息。
              </p>
            </div>
          )}

          <button
            onClick={handleCreateOrder}
            disabled={loading || !selectedSku}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? '创建订单中...' : '创建订单'}
          </button>
        </div>
      )}

      {/* 步骤3：USDC支付 */}
      {currentStep === 3 && orderResult && (
        <div className="bg-slate-800 rounded-lg p-6">
          <h2 className="text-2xl font-semibold mb-4">步骤3: USDC支付</h2>
          
          {/* 订单信息 */}
          <div className="bg-slate-700/50 rounded-lg p-4 mb-6">
            <h3 className="font-semibold mb-2">订单信息:</h3>
            <div className="text-sm space-y-1">
              <div>订单ID: <span className="font-mono">{orderResult.orderId}</span></div>
              <div>状态: <span className="text-yellow-400">{orderResult.status}</span></div>
              <div>创建时间: {new Date(orderResult.createdAt).toLocaleString()}</div>
              <div>
                支付金额: {(paymentAmountUSDC ?? (selectedSku?.premium ?? 0) / 100).toFixed(4)} USDC
              </div>
            </div>
          </div>

          <button
            onClick={handleUSDCTransfer}
            disabled={loading}
            className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? '处理支付中...' : '执行USDC支付'}
          </button>
        </div>
      )}

      {/* 步骤4：确认支付 */}
      {currentStep === 4 && paymentResult && (
        <div className="bg-slate-800 rounded-lg p-6">
          <h2 className="text-2xl font-semibold mb-4">步骤4: 确认支付</h2>
          
          {/* 支付信息 */}
          <div className="bg-slate-700/50 rounded-lg p-4 mb-6">
            <h3 className="font-semibold mb-2">支付信息:</h3>
            <div className="text-sm space-y-1">
              <div>交易哈希: <span className="font-mono">{paymentResult.transactionHash}</span></div>
              <div>状态: <span className="text-green-400">{paymentResult.status}</span></div>
              <div>金额: ${(paymentResult.amount / 100).toFixed(2)}</div>
            </div>
          </div>

          <button
            onClick={handleConfirmPayment}
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? '确认中...' : '确认支付'}
          </button>
        </div>
      )}

      {/* 步骤5：完成 */}
      {currentStep === 5 && (
        <div className="bg-slate-800 rounded-lg p-6 text-center">
          <div className="text-6xl mb-4">🎉</div>
          <h2 className="text-2xl font-semibold mb-2">购买流程完成!</h2>
          <p className="text-slate-300 mb-6">您的保险购买已成功完成</p>
          
          <div className="bg-green-900/50 border border-green-700 rounded-lg p-4 mb-6">
            <h3 className="font-semibold mb-2">订单详情:</h3>
            <div className="text-sm space-y-1 text-left">
              <div>订单ID: <span className="font-mono">{orderResult?.orderId}</span></div>
              <div>交易哈希: <span className="font-mono">{paymentResult?.transactionHash}</span></div>
              <div>产品: {selectedSku?.title}</div>
              <div>保费: ${selectedSku ? (selectedSku.premium / 100).toFixed(2) : '0.00'}</div>
              <div>保额: ${selectedSku ? (selectedSku.payout / 100).toFixed(2) : '0.00'}</div>
            </div>
          </div>

          <div className="flex gap-4 justify-center">
            <button
              onClick={handleReset}
              className="bg-slate-600 hover:bg-slate-500 text-white font-bold py-2 px-6 rounded transition-colors"
            >
              重新开始
            </button>
            <button
              onClick={() => window.location.href = '/orders'}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-6 rounded transition-colors"
            >
              查看订单
            </button>
          </div>
        </div>
      )}

      {/* 加载状态 */}
      {loading && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-slate-800 rounded-lg p-6 text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
            <p className="text-white">处理中...</p>
          </div>
        </div>
      )}
    </div>
  );
}
