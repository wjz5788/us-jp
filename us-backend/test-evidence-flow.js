#!/usr/bin/env node

/**
 * 证据流程测试脚本
 * 测试证据导入、上链和赔付的完整流程
 */

import fetch from 'node-fetch';

const BASE_URL = 'http://localhost:3001';

async function testEvidenceFlow() {
  console.log('=== 开始测试证据流程 ===\n');

  try {
    // 1. 测试证据导入
    console.log('1. 测试证据导入...');
    const importResponse = await fetch(`${BASE_URL}/admin/evidence/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        evidencePath: '/Users/zhaomosheng/Desktop/evidence/2938801601245126656',
        orderId: 'test-order-001'
      })
    });

    if (!importResponse.ok) {
      const error = await importResponse.text();
      console.log(`证据导入失败: ${importResponse.status} - ${error}`);
      
      // 如果订单不存在，先创建一个测试订单
      console.log('创建测试订单...');
      await createTestOrder();
      
      // 重新尝试导入
      const retryResponse = await fetch(`${BASE_URL}/admin/evidence/import`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          evidencePath: '/Users/zhaomosheng/Desktop/evidence/2938801601245126656',
          orderId: 'test-order-001'
        })
      });

      if (!retryResponse.ok) {
        const retryError = await retryResponse.text();
        throw new Error(`证据导入重试失败: ${retryResponse.status} - ${retryError}`);
      }
      
      const importResult = await retryResponse.json();
      console.log(`证据导入成功: ${JSON.stringify(importResult, null, 2)}`);
    } else {
      const importResult = await importResponse.json();
      console.log(`证据导入成功: ${JSON.stringify(importResult, null, 2)}`);
    }

    // 2. 测试证据上链
    console.log('\n2. 测试证据上链...');
    const evidenceId = 'test-evidence-001'; // 从导入结果中获取
    const onchainResponse = await fetch(`${BASE_URL}/admin/evidence/${evidenceId}/onchain`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      }
    });

    if (!onchainResponse.ok) {
      const error = await onchainResponse.text();
      console.log(`证据上链失败: ${onchainResponse.status} - ${error}`);
    } else {
      const onchainResult = await onchainResponse.json();
      console.log(`证据上链成功: ${JSON.stringify(onchainResult, null, 2)}`);
      
      // 等待上链确认
      console.log('等待上链确认...');
      await new Promise(resolve => setTimeout(resolve, 7000));
    }

    // 3. 测试证据验证赔付
    console.log('\n3. 测试证据验证赔付...');
    const payoutResponse = await fetch(`${BASE_URL}/admin/payout/with-evidence`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        claimId: 'test-claim-001',
        evidencePath: '/Users/zhaomosheng/Desktop/evidence/2938801601245126656'
      })
    });

    if (!payoutResponse.ok) {
      const error = await payoutResponse.text();
      console.log(`证据验证赔付失败: ${payoutResponse.status} - ${error}`);
      
      // 如果理赔不存在，先创建一个测试理赔
      console.log('创建测试理赔...');
      await createTestClaim();
      
      // 重新尝试赔付
      const retryPayoutResponse = await fetch(`${BASE_URL}/admin/payout/with-evidence`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          claimId: 'test-claim-001',
          evidencePath: '/Users/zhaomosheng/Desktop/evidence/2938801601245126656'
        })
      });

      if (!retryPayoutResponse.ok) {
        const retryError = await retryPayoutResponse.text();
        console.log(`证据验证赔付重试失败: ${retryPayoutResponse.status} - ${retryError}`);
      } else {
        const payoutResult = await retryPayoutResponse.json();
        console.log(`证据验证赔付成功: ${JSON.stringify(payoutResult, null, 2)}`);
      }
    } else {
      const payoutResult = await payoutResponse.json();
      console.log(`证据验证赔付成功: ${JSON.stringify(payoutResult, null, 2)}`);
    }

    console.log('\n=== 证据流程测试完成 ===');

  } catch (error) {
    console.error('测试过程中发生错误:', error);
  }
}

async function createTestOrder() {
  // 在数据库中创建测试订单
  const db = await import('./src/db.js');
  
  const testOrder = {
    id: 'test-order-001',
    skuId: 'test-sku-001',
    exchange: 'binance',
    pair: 'BTCUSDT',
    orderRef: 'test-ref-001',
    premium: 1000, // 10美元
    payout: 50000, // 500美元
    wallet: '0x1234567890123456789012345678901234567890',
    status: 'active',
    createdAt: new Date().toISOString()
  };

  try {
    db.prepare(`
      INSERT OR IGNORE INTO orders (id, skuId, exchange, pair, orderRef, premium, payout, wallet, status, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      testOrder.id, testOrder.skuId, testOrder.exchange, testOrder.pair, 
      testOrder.orderRef, testOrder.premium, testOrder.payout, testOrder.wallet,
      testOrder.status, testOrder.createdAt
    );
    console.log('测试订单创建成功');
  } catch (error) {
    console.log('测试订单已存在或创建失败:', error.message);
  }
}

async function createTestClaim() {
  // 在数据库中创建测试理赔
  const db = await import('./src/db.js');
  
  const testClaim = {
    id: 'test-claim-001',
    orderId: 'test-order-001',
    wallet: '0x1234567890123456789012345678901234567890',
    evidenceHash: 'test-hash-001',
    reason: 'liquidation',
    status: 'approved',
    createdAt: new Date().toISOString()
  };

  try {
    db.prepare(`
      INSERT OR IGNORE INTO claims (id, orderId, wallet, evidenceHash, reason, status, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      testClaim.id, testClaim.orderId, testClaim.wallet, testClaim.evidenceHash,
      testClaim.reason, testClaim.status, testClaim.createdAt
    );
    console.log('测试理赔创建成功');
  } catch (error) {
    console.log('测试理赔已存在或创建失败:', error.message);
  }
}

// 运行测试
testEvidenceFlow().catch(console.error);