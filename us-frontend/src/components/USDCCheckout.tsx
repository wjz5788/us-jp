import React, { useMemo, useState } from 'react';
import { ethers } from 'ethers';
import { useWallet } from '../contexts/WalletContext';
import {
  createDirectOrder,
  confirmDirectOrder,
  DirectOrderResponse,
  DirectOrderConfirmResponse,
} from '../services/order';

type Step = 'prepare' | 'order' | 'paid' | 'confirmed';

const BASE_CHAIN_HEX = '0x2105';

declare global {
  interface Window {
    ethereum?: any;
  }
}

function getEthereumProvider(): any {
  if (typeof window === 'undefined' || !(window as any).ethereum) {
    throw new Error('未检测到浏览器钱包，请先安装 MetaMask');
  }
  return (window as any).ethereum;
}

async function ensureBaseNetwork(ethereum: any) {
  try {
    await ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: BASE_CHAIN_HEX }],
    });
  } catch (error: any) {
    if (error?.code === 4902) {
      await ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: BASE_CHAIN_HEX,
          chainName: 'Base Mainnet',
          nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
          rpcUrls: ['https://mainnet.base.org'],
          blockExplorerUrls: ['https://basescan.org'],
        }],
      });
    } else {
      throw error;
    }
  }
}

export function USDCCheckout() {
  const { account, isConnected, connectWallet } = useWallet();
  const [skuId, setSkuId] = useState('DAY_24H_FIXED');
  const [amount, setAmount] = useState('25');
  const [memo, setMemo] = useState('');
  const [order, setOrder] = useState<DirectOrderResponse | null>(null);
  const [txHash, setTxHash] = useState('');
  const [confirmResult, setConfirmResult] = useState<DirectOrderConfirmResponse | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);

  const currentStep: Step = useMemo(() => {
    if (confirmResult) return 'confirmed';
    if (txHash) return 'paid';
    if (order) return 'order';
    return 'prepare';
  }, [order, txHash, confirmResult]);

  const resetFlow = () => {
    setOrder(null);
    setTxHash('');
    setConfirmResult(null);
    setStatus('');
    setError('');
  };

  const handleCreateOrder = async () => {
    if (!isConnected || !account) {
      await connectWallet();
      if (!window.ethereum?.selectedAddress) {
        setError('请先连接钱包');
        return;
      }
    }

    setIsCreating(true);
    setError('');
    setStatus('正在创建订单...');

    try {
      const directOrder = await createDirectOrder({
        skuId,
        amountUSDC: amount,
        wallet: account ?? window.ethereum?.selectedAddress,
        memo: memo || undefined,
      });

      setOrder(directOrder);
      setTxHash('');
      setConfirmResult(null);
      setStatus('✅ 订单创建成功，请按照指示完成链上转账');
    } catch (err: any) {
      console.error(err);
      setError(err?.message ?? '创建订单失败');
      setStatus('');
    } finally {
      setIsCreating(false);
    }
  };

  const handleTransfer = async () => {
    if (!order) {
      setError('请先创建订单');
      return;
    }

    try {
      setIsPaying(true);
      setError('');
      setStatus('正在请求钱包签名...');

      const ethereum = getEthereumProvider();
      await ensureBaseNetwork(ethereum);

      const provider = new ethers.BrowserProvider(ethereum);
      const signer = await provider.getSigner();

      const usdc = new ethers.Contract(
        order.usdcToken,
        ['function transfer(address to, uint256 amount) returns (bool)'],
        signer
      );

      const amountBaseUnits = ethers.parseUnits(
        order.amountUSDC.toString(),
        order.decimals ?? 6
      );

      const tx = await usdc.transfer(order.merchantAddress, amountBaseUnits);
      setTxHash(tx.hash);
      setStatus('交易已广播，等待链上确认...');

      await tx.wait();
      setStatus('✅ 链上确认完成，点击“确认收款”回填 TxHash');
    } catch (err: any) {
      console.error(err);
      setError(err?.message ?? 'USDC 转账失败');
      setTxHash('');
      setStatus('');
    } finally {
      setIsPaying(false);
    }
  };

  const handleConfirm = async () => {
    if (!order || !txHash) {
      setError('缺少订单或交易哈希');
      return;
    }

    setIsConfirming(true);
    setError('');
    setStatus('正在验证链上支付...');

    try {
      const result = await confirmDirectOrder({
        orderId: order.orderId,
        txHash,
        wallet: account ?? undefined,
      });
      setConfirmResult(result);
      setStatus('✅ 订单已标记为 paid，收单完成');
    } catch (err: any) {
      console.error(err);
      setError(err?.message ?? '确认支付失败');
    } finally {
      setIsConfirming(false);
    }
  };

  const instructionList = useMemo(() => {
    if (!order) return [];
    return [
      { label: 'Chain ID', value: order.chainId },
      { label: 'USDC Token', value: order.usdcToken },
      { label: '收款地址', value: order.merchantAddress },
      { label: '支付金额 (USDC)', value: order.amountUSDC },
    ];
  }, [order]);

  return (
    <div className="max-w-2xl mx-auto p-6 bg-slate-800 rounded-xl">
      <h2 className="text-2xl font-bold text-white mb-6">Base USDC 直付流程</h2>

      <div className="space-y-5">
        <section className="bg-slate-700 rounded-lg p-4 space-y-3">
          <header className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-white">Step 0 · 连接钱包</h3>
            <span className="text-sm text-slate-300">
              {isConnected ? '✅ 已连接' : '⚠️ 未连接'}
            </span>
          </header>
          <p className="text-sm text-slate-300">
            仅支持 Base Mainnet (chainId 8453)。点击下方按钮切换网络并连接钱包。
          </p>
          <div className="flex items-center justify-between bg-slate-800/60 rounded-lg px-3 py-2">
            <div className="text-xs text-slate-300 break-all font-mono">
              {account ?? '未连接'}
            </div>
            {!isConnected && (
              <button
                onClick={connectWallet}
                className="px-4 py-2 text-sm font-semibold rounded-md bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                连接钱包
              </button>
            )}
          </div>
        </section>

        <section className="bg-slate-700 rounded-lg p-4 space-y-4">
          <header className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-white">Step 1 · 创建待付订单</h3>
            <span className="text-xs text-slate-300">返回 orderId + 指令</span>
          </header>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs text-slate-400 mb-1">SKU</label>
              <input
                type="text"
                value={skuId}
                onChange={(e) => setSkuId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-md text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">金额 (USDC)</label>
              <input
                type="number"
                value={amount}
                min="0.01"
                step="0.01"
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-md text-white text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">备注 (可选)</label>
            <input
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-md text-white text-sm"
              placeholder="链下订单号 / 业务标识"
            />
          </div>

          <button
            onClick={handleCreateOrder}
            disabled={isCreating}
            className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-600 text-white font-semibold py-3 rounded-md transition-colors"
          >
            {isCreating ? '生成中...' : '生成待付订单'}
          </button>

          {order && (
            <div className="bg-slate-800/70 rounded-lg p-4 space-y-2">
              <div className="text-xs text-slate-400">Order ID</div>
              <div className="text-sm font-mono text-white break-all">{order.orderId}</div>
              <div className="grid gap-2 mt-3">
                {instructionList.map((item) => (
                  <div key={item.label} className="text-sm text-slate-300 flex justify-between">
                    <span>{item.label}</span>
                    <span className="font-mono">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="bg-slate-700 rounded-lg p-4 space-y-4">
          <header className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-white">Step 2 · 直付 USDC</h3>
            <span className="text-xs text-slate-300">钱包直接调用 transfer()</span>
          </header>
          <p className="text-sm text-slate-300">
            点击按钮后前端会自动调用 `USDC.transfer` 将资金转入商户金库地址。
          </p>
          <button
            onClick={handleTransfer}
            disabled={!order || isPaying}
            className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-600 text-white font-semibold py-3 rounded-md transition-colors"
          >
            {isPaying ? '链上转账中...' : '发起 USDC 转账'}
          </button>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Tx Hash（可手动修改）</label>
            <input
              type="text"
              value={txHash}
              onChange={(e) => setTxHash(e.target.value.trim())}
              placeholder="0x..."
              className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-md text-white text-sm font-mono"
            />
          </div>
        </section>

        <section className="bg-slate-700 rounded-lg p-4 space-y-4">
          <header className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-white">Step 3 · 回填与校验</h3>
            <span className="text-xs text-slate-300">RPC 校验 Transfer 日志</span>
          </header>
          <button
            onClick={handleConfirm}
            disabled={!txHash || !order || isConfirming}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-600 text-white font-semibold py-3 rounded-md transition-colors"
          >
            {isConfirming ? '校验中...' : '确认收款并落库'}
          </button>

          {confirmResult && (
            <div className="bg-slate-800/70 rounded-lg p-4 space-y-1 text-sm text-slate-300">
              <div>状态：{confirmResult.status}</div>
              <div>到账地址：{confirmResult.merchantAddress}</div>
              <div>付款地址：{confirmResult.wallet}</div>
              <div>金额：{confirmResult.amountUSDC} USDC</div>
              <div className="font-mono break-all text-xs">
                Tx: {confirmResult.txHash}
              </div>
            </div>
          )}
        </section>

        {(status || error) && (
          <div className="bg-slate-700 rounded-lg p-4 space-y-2">
            {status && <div className="text-sm text-emerald-300">{status}</div>}
            {error && <div className="text-sm text-red-300">{error}</div>}
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={resetFlow}
            className="flex-1 bg-slate-600 hover:bg-slate-700 text-white font-medium py-2 rounded-md"
          >
            重置流程
          </button>
          {!order && (
            <button
              onClick={() => setAmount('25')}
              className="px-4 py-2 text-sm font-medium bg-slate-600 hover:bg-slate-700 text-white rounded-md"
            >
              设为 25 USDC
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default USDCCheckout;
