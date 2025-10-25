// SPDX-License-Identifier: MIT
/**
 * @file App.tsx
 * @description LiqPass前端应用主入口文件
 * @author LiqPass Team
 * @version 1.0.0
 * 
 * 主要功能：
 * - 路由配置和管理
 * - 钱包连接上下文提供
 * - 全局布局和导航
 * - 页面组件渲染
 */

import React, { useMemo } from 'react';
import { Route, normalizePath, RouteDefinition } from './router';
import { HomePage } from './pages/Home';
import { HelpPage } from './pages/Help';
import { VerifyPage } from './pages/Verify';
import { OrderVerificationPage } from './pages/OrderVerification';
import { NewUserVerificationPage } from './pages/NewUserVerification';
import { CreateOrderPage } from './pages/CreateOrder';
import { ClaimPage } from './pages/Claim';
import { OrderHistoryPage } from './pages/OrderHistory';
import { ProductsPage } from './pages/Products';
import { ProductDetailPage } from './pages/ProductDetail';
import QuoteDemo from './pages/QuoteDemo';
import { VerificationDemoPage } from './pages/VerificationDemo';
import { TestFlowPage } from './pages/TestFlow';
import { PLFlow } from './components/PLFlow';
import Settings from './pages/Settings';
import { WalletConnectNav } from './components/WalletConnectNav';
import { WalletProvider } from './contexts/WalletContext';
import { NewVerificationFlowPage } from './pages/NewVerificationFlow';
import { PaymentSuccessPage } from './pages/PaymentSuccess';
import { OrderDetailPage } from './pages/OrderDetail';
import { LiquidationClaimPage } from './pages/LiquidationClaim';
import { DirectCheckoutTestPage } from './pages/DirectCheckoutTest';

import { ClaimVerificationPage } from './pages/ClaimVerificationPage';
import { CompletePurchaseFlowPage } from './pages/CompletePurchaseFlow';

/**
 * 路由配置数组
 * 定义应用的所有页面路由和对应的组件
 */
const routes: RouteDefinition[] = [
  Route({ path: '/', element: { id: 'home', label: { zh: 'Home', en: 'Home' }, component: HomePage } }),
  Route({ path: '/quote-demo', element: { id: 'quote-demo', label: { zh: 'Quote Demo', en: 'Quote Demo' }, component: QuoteDemo } }),
  Route({ path: '/verification-demo', element: { id: 'verification-demo', label: { zh: 'Verification Demo', en: 'Verification Demo' }, component: VerificationDemoPage } }),
  Route({ path: '/test-flow', element: { id: 'test-flow', label: { zh: '测试流程', en: 'Test Flow' }, component: TestFlowPage } }),
  Route({ path: '/complete-purchase', element: { id: 'complete-purchase', label: { zh: '完整购买流程', en: 'Complete Purchase' }, component: CompletePurchaseFlowPage } }),
  Route({ path: '/admin/verify-claims', element: { id: 'admin-verify-claims', label: { zh: '理赔审核', en: 'Claim Verification' }, component: ClaimVerificationPage } }),
  Route({ path: '/products', element: { id: 'products', label: { zh: 'Products', en: 'Products' }, component: ProductsPage } }),
  Route({ path: '/product/:id', element: { id: 'product-detail', label: { zh: 'Product Detail', en: 'Product Detail' }, component: ProductDetailPage } }),
  Route({ path: '/verify', element: { id: 'verify', label: { zh: 'Verify', en: 'Verify' }, component: VerifyPage } }),
  Route({ path: '/order-verification', element: { id: 'order-verification', label: { zh: 'Order Verification', en: 'Order Verification' }, component: OrderVerificationPage } }),
  Route({ path: '/new-user-verification', element: { id: 'new-user-verification', label: { zh: '新用户验证', en: 'New User Verification' }, component: NewUserVerificationPage } }),
  Route({ path: '/create-order', element: { id: 'create-order', label: { zh: 'Create Order', en: 'Create Order' }, component: CreateOrderPage } }),
  Route({ path: '/claim', element: { id: 'claim', label: { zh: 'Claim', en: 'Claim' }, component: ClaimPage } }),
  Route({ path: '/history', element: { id: 'history', label: { zh: 'Order History', en: 'Order History' }, component: OrderHistoryPage } }),
  Route({ path: '/order/:orderId', element: { id: 'order-detail', label: { zh: 'Order Detail', en: 'Order Detail' }, component: OrderDetailPage } }),
  Route({ path: '/payment-success', element: { id: 'payment-success', label: { zh: 'Payment Success', en: 'Payment Success' }, component: PaymentSuccessPage } }),
  Route({ path: '/liquidation-claim', element: { id: 'liquidation-claim', label: { zh: 'Liquidation Claim', en: 'Liquidation Claim' }, component: LiquidationClaimPage } }),
  Route({ path: '/help', element: { id: 'help', label: { zh: 'Help', en: 'Help' }, component: HelpPage } }),
  Route({ path: '/pl-flow', element: { id: 'pl-flow', label: { zh: 'PL Flow', en: 'PL Flow' }, component: PLFlow } }),
  Route({ path: '/settings', element: { id: 'settings', label: { zh: 'Settings', en: 'Settings' }, component: Settings } }),
  Route({ path: '/new-verification-flow', element: { id: 'new-verification-flow', label: { zh: '新验证流程', en: 'New Verification Flow' }, component: NewVerificationFlowPage } }),
  Route({ path: '/direct-checkout', element: { id: 'direct-checkout', label: { zh: 'USDC直付', en: 'Direct Checkout' }, component: DirectCheckoutTestPage } }),
];

/**
 * 获取当前路径
 * @returns 标准化的当前路径
 */
function getCurrentPath(): string {
  return normalizePath(window.location.pathname);
}

/**
 * 主应用组件
 * 负责渲染整个应用的布局和路由
 */
export default function App() {
  const path = getCurrentPath();
  
  // 根据当前路径找到对应的路由配置
  const route = useMemo(() => {
    return routes.find(r => r.path === path) || routes[0];
  }, [path]);
  
  const Page = route.component;
  
  // 路由初始化效果
  React.useEffect(() => {
    if (route.init) route.init();
  }, [route]);
  
  return (
    <WalletProvider>
      <div className="min-h-screen flex flex-col">
        {/* 顶部导航栏 */}
        <header className="bg-slate-900 border-b border-slate-800">
          <div className="container mx-auto px-4 py-4">
            <nav className="flex items-center justify-between">
              <div className="flex space-x-6">
                {/* 主要导航链接 */}
                {routes.filter(r => r.id !== 'settings' && r.id !== 'new-user-verification' && r.id !== 'new-verification-flow' && r.id !== 'order-detail' && r.id !== 'payment-success' && r.id !== 'liquidation-claim' && r.id !== 'complete-purchase').map((r) => (
                  <a
                    key={r.id}
                    href={r.path}
                    className={`text-sm font-medium transition-colors hover:text-white ${
                      path === r.path ? 'text-white' : 'text-slate-400'
                    }`}
                  >
                    {r.label.en}
                  </a>
                ))}
                {/* 特殊导航链接 */}
                <a
                  href="/complete-purchase"
                  className={`text-sm font-medium transition-colors hover:text-white ${
                    path === '/complete-purchase' ? 'text-white' : 'text-slate-400'
                  }`}
                >
                  完整购买流程
                </a>
                <a
                  href="/new-verification-flow"
                  className={`text-sm font-medium transition-colors hover:text-white ${
                    path === '/new-verification-flow' ? 'text-white' : 'text-slate-400'
                  }`}
                >
                  新验证流程
                </a>
                <a
                  href="/new-user-verification"
                  className={`text-sm font-medium transition-colors hover:text-white ${
                    path === '/new-user-verification' ? 'text-white' : 'text-slate-400'
                  }`}
                >
                  新用户验证
                </a>
                <a
                  href="/admin/verify-claims"
                  className={`text-sm font-medium transition-colors hover:text-white ${
                    path === '/admin/verify-claims' ? 'text-white' : 'text-slate-400'
                  }`}
                >
                  Claim Verification
                </a>
                <a
                  href="/settings"
                  className={`text-sm font-medium transition-colors hover:text-white ${
                    path === '/settings' ? 'text-white' : 'text-slate-400'
                  }`}
                >
                  Settings
                </a>
                <a
                  href="/direct-checkout"
                  className={`text-sm font-medium transition-colors hover:text-white ${
                    path === '/direct-checkout' ? 'text-white' : 'text-slate-400'
                  }`}
                >
                  USDC Checkout
                </a>
              </div>
              {/* 钱包连接导航 */}
              <WalletConnectNav />
            </nav>
          </div>
        </header>
        
        {/* 主内容区域 */}
        <main className="flex-1 container mx-auto px-4 py-8">
          <Page />
        </main>
        
        {/* 底部页脚 */}
        <footer className="bg-slate-900 border-t border-slate-800 py-4">
          <div className="container mx-auto px-4 text-center text-slate-400 text-sm">
            © 2024 LiqPass. All rights reserved.
          </div>
        </footer>
      </div>
    </WalletProvider>
  );
}
