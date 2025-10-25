#!/usr/bin/env node

/**
 * 简单证据流程测试脚本
 * 测试证据导入和上链功能
 */

import fetch from 'node-fetch';

const BASE_URL = 'http://localhost:3001';

async function testEvidenceImport() {
  console.log('=== 开始测试证据导入 ===\n');

  try {
    // 使用现有的订单ID
    const orderId = 'e265e881-597c-4afb-915d-366ca40d1adc';
    const evidencePath = '/Users/zhaomosheng/Desktop/evidence/2938801601245126656';

    // 1. 测试证据导入
    console.log('1. 测试证据导入...');
    console.log(`订单ID: ${orderId}`);
    console.log(`证据路径: ${evidencePath}`);

    const importResponse = await fetch(`${BASE_URL}/admin/evidence/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        evidencePath: evidencePath,
        orderId: orderId
      })
    });

    if (!importResponse.ok) {
      const error = await importResponse.text();
      console.log(`证据导入失败: ${importResponse.status} - ${error}`);
      return;
    }

    const importResult = await importResponse.json();
    console.log(`证据导入成功: ${JSON.stringify(importResult, null, 2)}`);

    const evidenceId = importResult.evidenceId;

    // 2. 测试证据上链
    console.log('\n2. 测试证据上链...');
    const onchainResponse = await fetch(`${BASE_URL}/admin/evidence/${evidenceId}/onchain`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      }
    });

    if (!onchainResponse.ok) {
      const error = await onchainResponse.text();
      console.log(`证据上链失败: ${onchainResponse.status} - ${error}`);
      return;
    }

    const onchainResult = await onchainResponse.json();
    console.log(`证据上链成功: ${JSON.stringify(onchainResult, null, 2)}`);

    // 等待上链确认
    console.log('等待上链确认...');
    await new Promise(resolve => setTimeout(resolve, 7000));

    // 3. 检查证据状态
    console.log('\n3. 检查证据状态...');
    const evidenceResponse = await fetch(`${BASE_URL}/admin/evidence/${evidenceId}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      }
    });

    if (!evidenceResponse.ok) {
      const error = await evidenceResponse.text();
      console.log(`获取证据详情失败: ${evidenceResponse.status} - ${error}`);
      return;
    }

    const evidenceResult = await evidenceResponse.json();
    console.log(`证据详情: ${JSON.stringify(evidenceResult, null, 2)}`);

    console.log('\n=== 证据导入和上链测试完成 ===');

  } catch (error) {
    console.error('测试过程中发生错误:', error);
  }
}

// 运行测试
testEvidenceImport().catch(console.error);