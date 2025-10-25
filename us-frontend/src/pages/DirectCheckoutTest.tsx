import React from 'react';
import USDCCheckout from '../components/USDCCheckout';

/**
 * 直付测试页：嵌入 USDCCheckout 组件，方便独立联调。
 */
export function DirectCheckoutTestPage() {
  return (
    <div className="space-y-6">
      <div className="bg-slate-900/80 border border-slate-700 rounded-xl p-6">
        <h1 className="text-3xl font-bold text-white mb-2">Base USDC 支付测试</h1>
        <p className="text-slate-300 text-sm leading-relaxed">
          步骤：1）连接钱包并自动切换 Base ；2）创建待付订单获取 orderId 与指令；
          3）点击按钮完成链上 USDC 转账；4）回填 TxHash 调用 /orders/confirm。
          该页面仅用于内部联调，真实产品可复用同一组件。
        </p>
      </div>
      <USDCCheckout />
    </div>
  );
}

export default DirectCheckoutTestPage;
