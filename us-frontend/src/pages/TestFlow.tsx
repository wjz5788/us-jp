
import React, { useState } from 'react';
import { createOrder, OrderPayload } from '../services/order';
import { createClaim, ClaimPayload } from '../services/claim';
import { submitPayout, PayoutRequest } from '../services/payout';

/**
 * SHA-256哈希函数
 * @param message 要哈希的消息
 * @returns 哈希值的十六进制字符串
 */
async function sha256(message: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  return hashHex;
}

/**
 * 端到端测试流程页面组件
 * 模拟完整的保险订单生命周期：创建订单 → 生成证明 → 提交理赔 → 链上赔付
 */
export function TestFlowPage() {
  // 状态管理
  const [wallet] = useState('0x' + Math.random().toString(16).substr(2, 40)); // 模拟钱包地址
  const [orderId, setOrderId] = useState<string | null>(null);
  const [claimId, setClaimId] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<object | null>(null);
  const [evidenceHash, setEvidenceHash] = useState<string | null>(null);
  const [payoutTxHash, setPayoutTxHash] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  /**
   * 添加日志记录
   * @param log 日志内容
   */
  const addLog = (log: string) => {
    setLogs(prev => [...prev, `${new Date().toLocaleTimeString()}: ${log}`]);
  };

  /**
   * 步骤1：创建保险订单
   */
  const handleCreateOrder = async () => {
    setLoading(true);
    setError(null);
    addLog('Attempting to create a mock insurance order...');
    try {
      const payload: OrderPayload = {
        skuId: 'SKU-LEVERAGE-GUARD-V3',
        exchange: 'Binance',
        pair: 'BTC/USDT',
        orderRef: `mock-order-${Date.now()}`,
        wallet: wallet,
        premium: 1, // 0.01 USDC
        payout: 200, // 200 USDC
        paymentMethod: 'usdc',
        paymentMethodUsed: 'usdc',
        transactionHash: '0x' + Math.random().toString(16).substr(2, 64), // Mock payment tx
      };
      const result = await createOrder(payload);
      setOrderId(result.orderId);
      addLog(`✅ Order created successfully! Order ID: ${result.orderId}`);
    } catch (e: any) {
      addLog(`❌ Error creating order: ${e.message}`);
      setError(e.message);
    }
    setLoading(false);
  };

  /**
   * 步骤2：模拟爆仓并生成证明
   */
  const handleGenerateProof = async () => {
    if (!orderId) {
      const msg = 'Cannot generate proof without an Order ID.';
      addLog(`❌ ${msg}`);
      setError(msg);
      return;
    }
    setLoading(true);
    setError(null);
    addLog('Simulating liquidation and generating evidence...');
    const mockEvidence = {
      orderId: orderId,
      liquidationPrice: "30000.00",
      timestamp: new Date().toISOString(),
      exchangeLog: "Liquidation event executed for position XYZ.",
    };
    setEvidence(mockEvidence);
    const hash = await sha256(JSON.stringify(mockEvidence));
    setEvidenceHash(hash);
    addLog(`✅ Evidence generated. Hash: ${hash}`);
    setLoading(false);
  };

  /**
   * 步骤3：提交理赔申请
   */
  const handleSubmitClaim = async () => {
    if (!orderId || !evidenceHash) {
      const msg = 'Order ID and Evidence Hash are required to submit a claim.';
      addLog(`❌ ${msg}`);
      setError(msg);
      return;
    }
    setLoading(true);
    setError(null);
    addLog('Submitting claim to the backend...');
    try {
      const payload: ClaimPayload = {
        orderId: orderId,
        wallet: wallet,
        evidenceHash: evidenceHash,
        reason: 'Liquidation event occurred during test flow.',
      };
      const result = await createClaim(payload);
      setClaimId(result.claimId);
      addLog(`✅ Claim submitted successfully! Claim ID: ${result.claimId}`);
    } catch (e: any) {
      addLog(`❌ Error submitting claim: ${e.message}`);
      setError(e.message);
    }
    setLoading(false);
  };

  /**
   * 步骤4：批准理赔并执行链上赔付
   */
  const handlePayout = async () => {
    if (!claimId) {
      const msg = 'Claim ID is required to execute a payout.';
      addLog(`❌ ${msg}`);
      setError(msg);
      return;
    }
    setLoading(true);
    setError(null);
    addLog(`Requesting payout for Claim ID: ${claimId}... (This is an admin action)`);
    try {
      // 在实际应用中，这应该从安全的管理面板完成
      // 后端/admin/payout端点会批准理赔并触发链上交易
      const payload: PayoutRequest = {
        claimId: claimId,
      };
      const result = await submitPayout(payload);
      setPayoutTxHash(result.transactionHash);
      addLog('✅ Payout process initiated!');
      addLog(`✅ On-chain transaction hash: ${result.transactionHash}`);
    } catch (e: any) {
      addLog(`❌ Error during payout: ${e.message}`);
      setError(e.message);
    }
    setLoading(false);
  };

  return (
    <div className="max-w-4xl mx-auto p-6 bg-slate-900 text-white rounded-lg">
      <h1 className="text-3xl font-bold mb-4">端到端测试流程</h1>
      <p className="text-slate-400 mb-6">
        此页面测试完整的生命周期：订单创建 → 证明生成 → 理赔提交 → 链上赔付
      </p>

      <div className="space-y-4">
        {/* 步骤1：创建模拟保险订单 */}
        <button onClick={handleCreateOrder} disabled={loading || !!orderId} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded disabled:opacity-50 disabled:cursor-not-allowed">
          1. 创建模拟保险订单
        </button>
        {orderId && <p className="text-green-400 text-center">订单已创建: {orderId}</p>}

        {/* 步骤2：模拟爆仓并生成证明 */}
        <button onClick={handleGenerateProof} disabled={loading || !orderId || !!evidenceHash} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded disabled:opacity-50 disabled:cursor-not-allowed">
          2. 模拟爆仓并生成证明
        </button>
        {evidenceHash && <p className="text-green-400 text-center">证据哈希: {evidenceHash.substring(0, 40)}...</p>}

        {/* 步骤3：向后端提交理赔 */}
        <button onClick={handleSubmitClaim} disabled={loading || !evidenceHash || !!claimId} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded disabled:opacity-50 disabled:cursor-not-allowed">
          3. 向后端提交理赔
        </button>
        {claimId && <p className="text-green-400 text-center">理赔已提交: {claimId}</p>}

        {/* 步骤4：执行链上赔付（管理员操作） */}
        <button onClick={handlePayout} disabled={loading || !claimId || !!payoutTxHash} className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded disabled:opacity-50 disabled:cursor-not-allowed">
          4. 执行链上赔付（管理员操作）
        </button>
        {payoutTxHash && <p className="text-green-400 text-center">赔付交易哈希: {payoutTxHash}</p>}
      </div>

      {/* 错误信息显示 */}
      {error && (
        <div className="mt-6 p-4 bg-red-900/50 border border-red-500 rounded">
          <h3 className="font-bold text-red-400">发生错误</h3>
          <p className="text-red-300">{error}</p>
        </div>
      )}

      {/* 日志显示区域 */}
      <div className="mt-6">
        <h2 className="text-xl font-semibold mb-2">日志</h2>
        <div className="bg-slate-800 p-4 rounded-lg h-64 overflow-y-auto">
          {logs.map((log, i) => (
            <p key={i} className="font-mono text-sm text-slate-300">{log}</p>
          ))}
        </div>
      </div>
      
      {/* 当前状态显示 */}
      <div className="mt-6 p-4 bg-slate-800 rounded text-xs text-slate-400">
        <h3 className="font-mono mb-2">当前状态:</h3>
        <pre className="whitespace-pre-wrap">
          {JSON.stringify({ wallet, orderId, claimId, evidence, evidenceHash, payoutTxHash }, null, 2)}
        </pre>
      </div>
    </div>
  );
}
