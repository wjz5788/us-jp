/**
 * @file verify-claims.js
 * @description 理赔验证脚本 - 自动验证交易所订单的清算状态
 * @author LiqPass Team
 * @notice 通过CCXT库连接交易所API，验证用户提交的理赔申请是否真实有效
 */

import path from 'node:path';           // 路径处理模块
import { fileURLToPath } from 'node:url';  // URL转文件路径
import { config as loadEnv } from 'dotenv';  // 环境变量加载
import ccxt from 'ccxt';               // 交易所API统一接口库
import db from '../db.js';             // 数据库连接

// --- 配置和初始化 ---
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVICE_ROOT = path.resolve(__dirname, '..', '..');

// 加载环境变量配置
loadEnv({ path: path.resolve(SERVICE_ROOT, '.env.us') });

// 交易所客户端实例集合
const exchanges = {};

// 初始化Binance交易所客户端
if (process.env.BINANCE_API_KEY && process.env.BINANCE_SECRET_KEY) {
  exchanges.binance = new ccxt.binance({
    apiKey: process.env.BINANCE_API_KEY,
    secret: process.env.BINANCE_SECRET_KEY,
  });
  console.log('[OK] Binance客户端初始化成功。');
}

// 初始化OKX交易所客户端
if (process.env.OKX_API_KEY && process.env.OKX_SECRET_KEY) {
  exchanges.okx = new ccxt.okx({
    apiKey: process.env.OKX_API_KEY,
    secret: process.env.OKX_SECRET_KEY,
    password: process.env.OKX_PASSPHRASE,
  });
  console.log('[OK] OKX客户端初始化成功。');
}

// --- 数据库查询 ---
const queries = {
  getPendingClaims: db.prepare("SELECT * FROM claims WHERE status = 'received'"),  // 获取待处理理赔
  getOrderById: db.prepare('SELECT * FROM orders WHERE id = ?'),  // 根据ID获取订单
  updateClaimStatus: db.prepare('UPDATE claims SET status = ?, reason = ? WHERE id = ?'),  // 更新理赔状态
};

/**
 * 验证清算状态的函数
 * 生产系统需要交易所特定的逻辑和仔细的交易数据分析
 * 此函数返回获取的交易数据以供管理员手动审查
 *
 * @param {object} exchange - CCXT交易所实例
 * @param {object} order - 数据库中的订单记录
 * @returns {Promise<{verified: boolean, reason: string, trades: any[]}>} 验证结果
 */
async function verifyLiquidation(exchange, order) {
  const symbol = order.pair.replace('USDT', '/USDT'); // 转换交易对格式，如 BTCUSDT -> BTC/USDT
  console.log(`  正在验证订单 ${order.id} 的交易对 ${symbol} 在 ${exchange.id} 上的清算状态...`);

  try {
    const since = new Date(order.createdAt).getTime();  // 订单创建时间作为查询起点
    const trades = await exchange.fetchMyTrades(symbol, since, 50);  // 获取最近50笔交易

    if (trades.length === 0) {
      return { verified: false, reason: '自订单创建以来未找到该交易对的交易记录。', trades: [] };
    }

    console.log(`  找到 ${trades.length} 笔交易进行分析。`);
    
    // 更现实的（但仍为通用）清算检查
    // 生产系统需要交易所特定的逻辑
    const liquidationTrade = trades.find(trade => {
      console.log(`    - 分析交易: ${trade.id} 于 ${trade.datetime}, 数量: ${trade.amount}, 价格: ${trade.price}`);
      
      // 规则1: 检查原始info对象中的明确清算标志
      // 这是最可靠的方法（例如，Binance的info.isMaker: false和特定订单类型）
      if (trade.info && (trade.info.isLiquidation || trade.info.liquidation)) {
        console.log(`      - 规则1匹配: 找到明确的清算标志。`);
        return true;
      }

      // 规则2: 检查特定的执行类型（例如，'LIQUIDATION', 'ADL'）
      if (trade.info && trade.info.execType === 'LIQUIDATION') {
        console.log(`      - 规则2匹配: 执行类型为'LIQUIDATION'。`);
        return true;
      }

      // 规则3: 检查与清算相关的手续费
      // 有时手续费以基础货币而非报价货币支付
      if (trade.fee && trade.fee.currency !== 'USDT' && trade.fee.currency !== 'USDC') {
         console.log(`      - 规则3匹配: 手续费以非标准货币(${trade.fee.currency})支付，可能表示清算。`);
         return true;
      }
      
      // 规则4（占位符）: 检查是否为针对持仓的平仓交易
      // 这很复杂，需要知道原始持仓方向（多头/空头）
      // 在此示例中，我们假设任何大规模卖出都可能是清算
      // 这是一个弱指标，应谨慎使用
      
      return false; // 未找到此交易的明确清算标记
    });

    if (liquidationTrade) {
      const reason = `在${exchange.id}上找到清算交易: ${liquidationTrade.id}。通过分析规则匹配。`;
      return { verified: true, reason, trades };
    }

    return { verified: false, reason: '在近期历史中未找到明确的清算交易。', trades };

  } catch (error) {
    console.error(`  使用${exchange.id}验证时出错:`, error.message);
    return { verified: false, reason: `API错误: ${error.message}`, trades: [] };
  }
}

/**
 * 主函数 - 执行理赔验证流程
 */
async function main() {
  console.log('开始理赔验证流程...');
  const pendingClaims = queries.getPendingClaims.all();  // 获取所有待处理理赔

  if (pendingClaims.length === 0) {
    console.log('没有待处理的理赔需要验证。');
    return;
  }

  console.log(`找到 ${pendingClaims.length} 个待处理理赔。`);

  // 逐个处理每个理赔申请
  for (const claim of pendingClaims) {
    console.log(`- 处理理赔 ${claim.id}...`);
    try {
      const order = queries.getOrderById.get(claim.orderId);  // 获取关联的订单信息
      if (!order) {
        console.log(`  - 订单 ${claim.orderId} 未找到。拒绝理赔。`);
        queries.updateClaimStatus.run('rejected', '原始订单未找到', claim.id);
        continue;
      }

      const exchangeClient = exchanges[order.exchange];  // 获取对应的交易所客户端
      if (!exchangeClient) {
        console.log(`  - 交易所'${order.exchange}'未配置或不受支持。拒绝理赔。`);
        queries.updateClaimStatus.run('rejected', `交易所'${order.exchange}'不受支持`, claim.id);
        continue;
      }

      // 验证清算状态
      const { verified, reason } = await verifyLiquidation(exchangeClient, order);

      if (verified) {
        console.log(`  - 成功: 理赔 ${claim.id} 已批准。原因: ${reason}`);
        queries.updateClaimStatus.run('approved', reason, claim.id);
      } else {
        console.log(`  - 失败: 理赔 ${claim.id} 被拒绝。原因: ${reason}`);
        queries.updateClaimStatus.run('rejected', reason, claim.id);
      }

    } catch (error) {
      console.error(`  - 处理理赔 ${claim.id} 时发生未处理错误:`, error);
      queries.updateClaimStatus.run('failed', '内部脚本错误', claim.id);
    }
  }

  console.log('理赔验证流程完成。');
}

// 执行主函数并处理异常
main().catch(error => {
  console.error('脚本意外失败:', error);
  process.exit(1);
});
