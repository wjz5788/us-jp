import React, { useState, useEffect } from 'react';
import {
  createClaim,
  type ClaimPayload,
  getClaimStatus,
  mockGetClaimStatus,
  type ClaimStatusResponse,
  verifyClaimOrder,
  type ClaimOrderVerificationResponse,
} from '../services/claim';
import { submitPayout, mockSubmitPayout, type PayoutRequest } from '../services/payout';

const EXCHANGES = [
  { value: 'binance', label: 'Binance' },
  { value: 'okx', label: 'OKX' },
  { value: 'bybit', label: 'Bybit' },
];

export function ClaimPage() {
  const [orderId, setOrderId] = useState('');
  const [wallet, setWallet] = useState('');
  const [evidenceHash, setEvidenceHash] = useState('');
  const [reason, setReason] = useState('liquidation');
  const [isLoading, setIsLoading] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isProcessingPayout, setIsProcessingPayout] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState(''); // 'success' or 'error'
  const [orderVerification, setOrderVerification] = useState<ClaimOrderVerificationResponse | null>(null);
  const [claimResult, setClaimResult] = useState<any>(null);
  const [payoutResult, setPayoutResult] = useState<any>(null);
  const [claimStatus, setClaimStatus] = useState<ClaimStatusResponse | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [selectedExchange, setSelectedExchange] = useState(EXCHANGES[0].value);

  // 自动连接钱包功能
  useEffect(() => {
    // 检查是否有已连接的钱包
    const connectedWallet = localStorage.getItem('connectedWallet');
    if (connectedWallet) {
      setWallet(connectedWallet);
    }
  }, []);

  const handleConnectWallet = async () => {
    try {
      // 模拟连接小狐狸钱包
      if (typeof window.ethereum !== 'undefined') {
        const accounts = await window.ethereum.request({ 
          method: 'eth_requestAccounts' 
        });
        if (accounts.length > 0) {
          const walletAddress = accounts[0];
          setWallet(walletAddress);
          localStorage.setItem('connectedWallet', walletAddress);
          setMessage('钱包连接成功！');
          setMessageType('success');
        }
      } else {
        setMessage('请安装MetaMask钱包');
        setMessageType('error');
      }
    } catch (error) {
      console.error('Error connecting wallet:', error);
      setMessage('钱包连接失败，请重试');
      setMessageType('error');
    }
  };

  const handleVerifyOrder = async () => {
    const trimmedOrderId = orderId.trim();
    const trimmedWallet = wallet.trim();

    if (!trimmedOrderId) {
      setMessage('请输入订单号');
      setMessageType('error');
      return;
    }

    if (!trimmedWallet) {
      setMessage('请先连接钱包');
      setMessageType('error');
      return;
    }

    setIsVerifying(true);
    setMessage('');
    setOrderVerification(null);

    try {
      const result = await verifyClaimOrder({
        orderId: trimmedOrderId,
        wallet: trimmedWallet,
        exchange: selectedExchange,
      });

      setOrderVerification(result);

      if (result.isClaimable) {
        setMessage('订单验证通过，可提交理赔。');
        setMessageType('success');
        if (!evidenceHash) {
          setEvidenceHash(`evidence_${trimmedOrderId}_${Date.now()}`);
        }
      } else {
        setMessage(result.claimableReason || '订单暂不符合理赔条件');
        setMessageType('error');
      }
    } catch (error: any) {
      console.error('Error verifying order:', error);
      setMessage(error?.message ?? '订单验证失败，请检查信息是否正确');
      setMessageType('error');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!orderVerification?.isClaimable) {
      setMessage(orderVerification ? '该订单当前状态不可理赔' : '请先验证订单');
      setMessageType('error');
      return;
    }

    setIsLoading(true);
    setMessage('');
    
    try {
      const payload: ClaimPayload = {
        orderId: orderVerification.orderId,
        wallet: wallet.trim(),
        evidenceHash: evidenceHash.trim(),
        reason,
      };
      
      const result = await createClaim(payload);
      
      setClaimResult(result);
      setMessage(`理赔提交成功！理赔编号：${result.claimId}`);
      setMessageType('success');
      
      // 自动触发赔付（模拟管理员操作）
      await handleProcessPayout(result.claimId);
    } catch (error) {
      console.error('Error submitting claim:', error);
      setMessage(`理赔提交失败：${error.message}`);
      setMessageType('error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleProcessPayout = async (claimId: string) => {
    setIsProcessingPayout(true);
    setMessage('正在处理赔付...');
    
    try {
      // 在开发环境中使用mock赔付，生产环境使用真实API
      const payoutFunction = process.env.NODE_ENV === 'development' ? mockSubmitPayout : submitPayout;
      
      const payoutRequest: PayoutRequest = {
        claimId: claimId,
      };
      
      const result = await payoutFunction(payoutRequest);
      
      setPayoutResult(result);
      setMessage(`赔付处理成功！交易哈希：${result.transactionHash}`);
      setMessageType('success');
    } catch (error) {
      console.error('Error processing payout:', error);
      setMessage(`赔付处理失败：${error.message}`);
      setMessageType('error');
    } finally {
      setIsProcessingPayout(false);
    }
  };

  // 查询理赔状态
  const handleCheckClaimStatus = async (claimId: string) => {
    setIsCheckingStatus(true);
    setClaimStatus(null);
    
    try {
      let result;
      if (process.env.NODE_ENV === 'development') {
        result = await mockGetClaimStatus(claimId);
      } else {
        result = await getClaimStatus(claimId);
      }
      
      setClaimStatus(result);
      console.log('理赔状态查询成功:', result);
    } catch (error) {
      console.error('理赔状态查询失败:', error);
      setClaimStatus({ 
        claimId: claimId,
        status: 'error',
        errorMessage: error instanceof Error ? error.message : '未知错误'
      } as ClaimStatusResponse);
    } finally {
      setIsCheckingStatus(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <h1 className="text-4xl font-bold text-white mb-6">Submit a Claim</h1>
      
      {message && (
        <div className={`p-4 rounded-lg mb-6 ${
          messageType === 'success' 
            ? 'bg-green-900 text-green-200' 
            : 'bg-red-900 text-red-200'
        }`}>
          {message}
        </div>
      )}
      
      <div className="bg-slate-800 rounded-lg p-6">
        <h2 className="text-2xl font-semibold text-white mb-4">Claim Information</h2>
        
        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Order ID
            </label>
            <input 
              type="text" 
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              placeholder="Enter your order ID"
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-md text-white"
              required
            />
          </div>
          
          <div className="mb-4">
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Wallet Address
            </label>
            <input 
              type="text" 
              value={wallet}
              onChange={(e) => setWallet(e.target.value)}
              placeholder="Enter your wallet address"
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-md text-white"
              required
            />
          </div>

          <div className="mb-4">
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Exchange
            </label>
            <select
              value={selectedExchange}
              onChange={(e) => setSelectedExchange(e.target.value)}
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-md text-white"
            >
              {EXCHANGES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div className="mb-6 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-slate-400">
              验证订单后才能提交理赔，请确保使用与订单相同的钱包。
            </p>
            <button
              type="button"
              onClick={handleVerifyOrder}
              disabled={isVerifying}
              className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:bg-slate-600"
            >
              {isVerifying ? '验证中...' : '验证订单'}
            </button>
          </div>

          {orderVerification && (
            <div className="mb-6 rounded-xl border border-slate-700 bg-slate-900/60 p-4 text-sm text-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-400">订单号</div>
                  <div className="font-mono break-all">{orderVerification.orderId}</div>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    orderVerification.isClaimable
                      ? 'bg-emerald-900 text-emerald-200'
                      : 'bg-amber-900 text-amber-200'
                  }`}
                >
                  {orderVerification.isClaimable ? '可提交理赔' : '暂不可理赔'}
                </span>
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                <div>
                  <div className="text-xs text-slate-400">交易所 / 交易对</div>
                  <div className="text-white">
                    {orderVerification.exchange?.toUpperCase() || '--'} / {orderVerification.pair}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">保费 / 赔付</div>
                  <div className="text-white">
                    {(orderVerification.premium / 100).toFixed(4)} / {(orderVerification.payout / 100).toFixed(4)} USDC
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">订单状态</div>
                  <div className="text-white">{orderVerification.status}</div>
                </div>
              </div>
              {!orderVerification.isClaimable && (
                <p className="mt-2 text-xs text-amber-300">
                  {orderVerification.claimableReason || '请联系支持团队确认理赔条件'}
                </p>
              )}
            </div>
          )}
          
          <div className="mb-4">
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Evidence Hash
            </label>
            <input 
              type="text" 
              value={evidenceHash}
              onChange={(e) => setEvidenceHash(e.target.value)}
              placeholder="Enter evidence hash"
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-md text-white"
              required
            />
          </div>
          
          <div className="mb-6">
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Reason
            </label>
            <select 
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-md text-white"
              required
            >
              <option value="liquidation">Liquidation</option>
              <option value="partial_liquidation">Partial Liquidation</option>
              <option value="other">Other</option>
            </select>
          </div>
          
          <button 
            type="submit" 
            disabled={isLoading || !orderVerification?.isClaimable}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 text-white font-bold py-2 px-4 rounded transition-colors"
          >
            {isLoading ? 'Submitting...' : 'Submit Claim'}
          </button>
        </form>
      </div>
      
      {/* 理赔结果展示 */}
      {claimResult && (
        <div className="mt-8 bg-green-900 rounded-lg p-6">
          <h2 className="text-2xl font-semibold text-white mb-4">理赔提交成功</h2>
          <div className="space-y-2 text-green-200">
            <p><strong>理赔编号：</strong>{claimResult.claimId}</p>
            <p><strong>提交时间：</strong>{new Date().toLocaleString()}</p>
            <p><strong>状态：</strong>已提交，等待处理</p>
          </div>
        </div>
      )}

      {/* 赔付结果展示 */}
      {payoutResult && (
        <div className="mt-8 bg-blue-900 rounded-lg p-6">
          <h2 className="text-2xl font-semibold text-white mb-4">赔付处理成功</h2>
          <div className="space-y-2 text-blue-200">
            <p><strong>理赔编号：</strong>{payoutResult.claimId}</p>
            <p><strong>收款地址：</strong>{payoutResult.recipient}</p>
            <p><strong>赔付金额：</strong>{payoutResult.amount} USDC</p>
            <p><strong>交易哈希：</strong>
              <a 
                href={`https://basescan.org/tx/${payoutResult.transactionHash}`} 
                target="_blank" 
                rel="noopener noreferrer"
                className="underline hover:text-blue-100"
              >
                {payoutResult.transactionHash}
              </a>
            </p>
            <p><strong>状态：</strong>已支付</p>
          </div>
        </div>
      )}

      {/* 理赔状态查询区域 */}
      {claimResult && (
        <div className="mt-8 bg-purple-900 rounded-lg p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-2xl font-semibold text-white">理赔状态查询</h2>
            <button
              onClick={() => handleCheckClaimStatus(claimResult.claimId)}
              disabled={isCheckingStatus}
              className="bg-purple-600 text-white px-4 py-2 rounded-md hover:bg-purple-700 disabled:bg-purple-800 disabled:cursor-not-allowed"
            >
              {isCheckingStatus ? '查询中...' : '查询状态'}
            </button>
          </div>
          
          {claimStatus && (
            <div className="mt-4 space-y-2 text-purple-200">
              <h3 className="text-xl font-semibold mb-2">当前状态:</h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p><strong>理赔ID:</strong> {claimStatus.claimId}</p>
                  <p><strong>订单ID:</strong> {claimStatus.orderId}</p>
                  <p><strong>钱包地址:</strong> {claimStatus.wallet}</p>
                </div>
                <div>
                  <p><strong>状态:</strong> 
                    <span className={`font-semibold ${
                      claimStatus.status === 'paid' ? 'text-green-400' :
                      claimStatus.status === 'approved' ? 'text-blue-400' :
                      claimStatus.status === 'pending' ? 'text-yellow-400' :
                      claimStatus.status === 'rejected' ? 'text-red-400' :
                      'text-gray-400'
                    }`}>
                      {claimStatus.status === 'paid' ? '已赔付' :
                       claimStatus.status === 'approved' ? '已批准' :
                       claimStatus.status === 'pending' ? '处理中' :
                       claimStatus.status === 'rejected' ? '已拒绝' :
                       claimStatus.status === 'error' ? '错误' : claimStatus.status}
                    </span>
                  </p>
                  <p><strong>创建时间:</strong> {claimStatus.createdAt}</p>
                </div>
              </div>
              
              {claimStatus.payoutAmount && (
                <p><strong>赔付金额:</strong> {claimStatus.payoutAmount} USDC</p>
              )}
              
              {claimStatus.transactionHash && (
                <p><strong>交易哈希:</strong> 
                  <a href={`https://basescan.org/tx/${claimStatus.transactionHash}`} target="_blank" rel="noopener noreferrer" className="text-purple-300 hover:underline ml-2">
                    {claimStatus.transactionHash.slice(0, 10)}...{claimStatus.transactionHash.slice(-8)}
                  </a>
                </p>
              )}
              
              {claimStatus.errorMessage && (
                <p className="text-red-400"><strong>错误信息:</strong> {claimStatus.errorMessage}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* 流程说明 */}
      <div className="mt-8 bg-slate-800 rounded-lg p-6">
        <h2 className="text-2xl font-semibold text-white mb-4">理赔流程说明</h2>
        <ol className="list-decimal list-inside space-y-2 text-slate-300">
          <li>连接小狐狸钱包</li>
          <li>输入爆仓订单号并验证</li>
          <li>提交理赔申请</li>
          <li>系统自动处理赔付</li>
          <li>USDC赔付到您的钱包地址</li>
          <li>使用"查询状态"按钮跟踪理赔进度</li>
        </ol>
      </div>
    </div>
  );
}
