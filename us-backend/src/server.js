/**
 * @file server.js
 * @description 美国后端服务器主文件，处理API请求、数据库操作和与日本验证服务器的交互
 */

// 导入必要的依赖包
import express from 'express';  // Web服务器框架
import cors from 'cors';        // 跨域资源共享
import fs from 'node:fs';       // 文件系统操作
import path from 'node:path';   // 路径处理
import { fileURLToPath } from 'node:url';  // URL转文件路径
import crypto from 'node:crypto';  // 加密功能
import { config as loadEnv } from 'dotenv';  // 环境变量加载
import { ethers } from 'ethers';
import db from './db.js';  // 数据库连接
import fetch from 'node-fetch';  // HTTP请求库

// 获取当前文件路径和目录
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVICE_ROOT = path.resolve(__dirname, '..');

// 加载环境变量配置
loadEnv({ path: path.resolve(SERVICE_ROOT, '.env.us') });

// 服务器配置常量
const PORT = Number.parseInt(process.env.US_PORT ?? process.env.PORT ?? '3001', 10);  // 服务器端口
const PAYOUT_MODE = process.env.PAYOUT_MODE ?? 'simulate';  // 赔付模式（模拟或实际）
const DEFAULT_PAYOUT_ADDRESS =
  process.env.DEFAULT_PAYOUT_ADDRESS ?? '0x00195EcF4FF21aB985b13FC741Cdf276C71D88A1';  // 默认赔付地址
const LOG_PATH = path.resolve(SERVICE_ROOT, process.env.LOG_PATH ?? './logs/us-backend.log');  // 日志文件路径
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN ?? 'http://localhost:5173,http://localhost:5174';  // 允许的跨域来源
const ALLOWED_HEADERS = (process.env.ALLOWED_HEADERS ??
  'Content-Type,Authorization,X-Service-Token,Idempotency-Key')  // 允许的HTTP头
  .split(',')
  .map((header) => header.trim())
  .filter(Boolean);

const BASE_RPC_URL = process.env.BASE_RPC_URL ?? 'https://mainnet.base.org';
const DIRECT_PAY_CHAIN_ID = Number.parseInt(process.env.DIRECT_PAY_CHAIN_ID ?? '8453', 10);
const DIRECT_PAY_DECIMALS = Number.parseInt(process.env.DIRECT_PAY_DECIMALS ?? '6', 10);
const DIRECT_PAY_CENTS_FACTOR = DIRECT_PAY_DECIMALS >= 2
  ? BigInt(10) ** BigInt(DIRECT_PAY_DECIMALS - 2)
  : 1n;
const DIRECT_PAY_USDC_ADDRESS_ENV =
  process.env.DIRECT_PAY_USDC_ADDRESS ?? '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const DIRECT_PAY_RECIPIENT_ENV = process.env.DIRECT_PAY_RECIPIENT ?? DEFAULT_PAYOUT_ADDRESS;
const AUTO_ONCHAIN_ENABLED = (process.env.AUTO_ONCHAIN ?? 'false').toLowerCase() === 'true';
const SIMULATED_ONCHAIN_ENABLED = (process.env.SIMULATED_ONCHAIN ?? 'true').toLowerCase() !== 'false';

let DIRECT_PAY_USDC_ADDRESS = DIRECT_PAY_USDC_ADDRESS_ENV;
let DIRECT_PAY_RECIPIENT_ADDRESS = DIRECT_PAY_RECIPIENT_ENV;
let DIRECT_PAY_ENABLED = true;

const ORDER_TEST_OVERRIDE_ENABLED = process.env.ALLOW_TEST_PREMIUM_OVERRIDE === 'true';
const ORDER_TEST_OVERRIDE_MAX_CENTS_RAW = Number.parseInt(process.env.TEST_PREMIUM_OVERRIDE_MAX_CENTS ?? '100000', 10);
const ORDER_TEST_OVERRIDE_MAX_CENTS = Number.isFinite(ORDER_TEST_OVERRIDE_MAX_CENTS_RAW) && ORDER_TEST_OVERRIDE_MAX_CENTS_RAW > 0
  ? ORDER_TEST_OVERRIDE_MAX_CENTS_RAW
  : 100000; // default = 1000.00 USDC in cents
const ORDER_TEST_OVERRIDE_WALLETS = new Set(
  (process.env.TEST_PREMIUM_OVERRIDE_WALLETS ?? '')
    .split(',')
    .map((item) => parseTestWallet(item))
    .filter((addr) => addr)
);

try {
  DIRECT_PAY_USDC_ADDRESS = ethers.getAddress(DIRECT_PAY_USDC_ADDRESS_ENV);
} catch (error) {
  console.error(`[direct-pay] Invalid USDC token address: ${DIRECT_PAY_USDC_ADDRESS_ENV}`, error.message);
  DIRECT_PAY_ENABLED = false;
}

try {
  DIRECT_PAY_RECIPIENT_ADDRESS = ethers.getAddress(DIRECT_PAY_RECIPIENT_ENV);
} catch (error) {
  console.error(`[direct-pay] Invalid merchant address: ${DIRECT_PAY_RECIPIENT_ENV}`, error.message);
  DIRECT_PAY_ENABLED = false;
}

const TRANSFER_EVENT_TOPIC = ethers.id('Transfer(address,address,uint256)');
let baseProvider;
try {
  baseProvider = new ethers.JsonRpcProvider(BASE_RPC_URL);
} catch (error) {
  console.error('[direct-pay] Failed to initialize Base RPC provider:', error.message);
  baseProvider = null;
  DIRECT_PAY_ENABLED = false;
}

if (!DIRECT_PAY_ENABLED) {
  console.warn('[direct-pay] Direct USDC payment flow is disabled due to configuration issues.');
}

fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });

db.exec(`
  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    orderId TEXT NOT NULL,
    txHash TEXT NOT NULL UNIQUE,
    chainId TEXT NOT NULL,
    tokenAddress TEXT NOT NULL,
    fromAddress TEXT NOT NULL,
    toAddress TEXT NOT NULL,
    amountBaseUnits TEXT NOT NULL,
    blockNumber INTEGER,
    status TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    confirmedAt TEXT,
    rawReceipt TEXT,
    FOREIGN KEY(orderId) REFERENCES orders(id)
  )
`);

// 创建证据存储相关表
db.exec(`
  CREATE TABLE IF NOT EXISTS evidence (
    id TEXT PRIMARY KEY,
    orderId TEXT NOT NULL,
    evidenceType TEXT NOT NULL, -- 'okx' or 'binance'
    evidencePath TEXT NOT NULL,
    metaJson TEXT NOT NULL,
    summaryJson TEXT NOT NULL,
    merkleRoot TEXT,
    merkleJson TEXT,
    orderJson TEXT,
    fillsJson TEXT,
    instrumentJson TEXT,
    billsJson TEXT,
    verificationResultJson TEXT,
    accountInfoJson TEXT,
    liquidationOrdersJson TEXT,
    positionJson TEXT,
    tradesJson TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    importedAt TEXT NOT NULL,
    FOREIGN KEY(orderId) REFERENCES orders(id)
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS evidence_onchain (
    id TEXT PRIMARY KEY,
    evidenceId TEXT NOT NULL,
    txHash TEXT NOT NULL UNIQUE,
    chainId TEXT NOT NULL,
    contractAddress TEXT NOT NULL,
    merkleRoot TEXT NOT NULL,
    evidenceHash TEXT NOT NULL,
    status TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    confirmedAt TEXT,
    FOREIGN KEY(evidenceId) REFERENCES evidence(id)
  )
`);

// --- Database functions (securely refactored) ---

const queries = {
  getIdempotencyRecord: db.prepare('SELECT key, route, reqHash, respJson FROM idempotency_keys WHERE key = ? AND route = ? LIMIT 1'),
  saveIdempotencyRecord: db.prepare('INSERT INTO idempotency_keys(key, route, reqHash, respJson, createdAt) VALUES (?, ?, ?, ?, ?)'),
  insertOrderRecord: db.prepare('INSERT INTO orders(id, wallet, skuId, exchange, pair, orderRef, premium, payout, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
  insertClaimRecord: db.prepare('INSERT INTO claims(id, orderId, wallet, evidenceHash, reason, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)'),
  orderExists: db.prepare('SELECT id FROM orders WHERE id = ? LIMIT 1'),
  getClaimById: db.prepare('SELECT * FROM claims WHERE id = ?'),
  getOrderById: db.prepare('SELECT * FROM orders WHERE id = ?'),
  getOrderByRef: db.prepare('SELECT * FROM orders WHERE orderRef = ? ORDER BY datetime(createdAt) DESC LIMIT 1'),
  updateClaimStatus: db.prepare('UPDATE claims SET status = ?, reason = ? WHERE id = ?'),
  insertPaymentRecord: db.prepare(`
    INSERT INTO payments(id, orderId, txHash, chainId, tokenAddress, fromAddress, toAddress, amountBaseUnits, blockNumber, status, createdAt, confirmedAt, rawReceipt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),
  getPaymentByTxHash: db.prepare('SELECT * FROM payments WHERE txHash = ? LIMIT 1'),
  markOrderPaid: db.prepare('UPDATE orders SET status = ?, wallet = ? WHERE id = ?'),
  getClaimWithOrder: db.prepare(`
    SELECT 
      c.id as claimId, c.status, c.orderId, c.wallet, c.evidenceHash, c.reason, 
      c.createdAt,
      o.skuId, o.exchange, o.pair, o.orderRef, o.premium, o.payout as payoutAmount
    FROM claims c
    LEFT JOIN orders o ON c.orderId = o.id
    WHERE c.id = ?
  `),
  // 证据相关查询
  insertEvidenceRecord: db.prepare(`
    INSERT INTO evidence(id, orderId, evidenceType, evidencePath, metaJson, summaryJson, merkleRoot, merkleJson, orderJson, fillsJson, instrumentJson, billsJson, verificationResultJson, accountInfoJson, liquidationOrdersJson, positionJson, tradesJson, status, importedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),
  getEvidenceById: db.prepare('SELECT * FROM evidence WHERE id = ?'),
  getEvidenceByOrderId: db.prepare('SELECT * FROM evidence WHERE orderId = ?'),
  getLatestEvidenceForOrder: db.prepare('SELECT * FROM evidence WHERE orderId = ? ORDER BY datetime(importedAt) DESC LIMIT 1'),
  getEvidenceByPathAndOrder: db.prepare('SELECT * FROM evidence WHERE orderId = ? AND evidencePath = ? LIMIT 1'),
  updateEvidenceStatus: db.prepare('UPDATE evidence SET status = ? WHERE id = ?'),
  insertEvidenceOnchainRecord: db.prepare(`
    INSERT INTO evidence_onchain(id, evidenceId, txHash, chainId, contractAddress, merkleRoot, evidenceHash, status, createdAt, confirmedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),
  getEvidenceOnchainByEvidenceId: db.prepare('SELECT * FROM evidence_onchain WHERE evidenceId = ?'),
  getEvidenceOnchainByTxHash: db.prepare('SELECT * FROM evidence_onchain WHERE txHash = ?'),
  updateEvidenceOnchainStatus: db.prepare('UPDATE evidence_onchain SET status = ?, confirmedAt = ? WHERE id = ?'),
  getLatestPaymentForOrder: db.prepare(`
    SELECT id, txHash, chainId, tokenAddress, fromAddress, toAddress, amountBaseUnits, blockNumber, status, createdAt, confirmedAt
    FROM payments
    WHERE orderId = ?
    ORDER BY datetime(createdAt) DESC
    LIMIT 1
  `),
};

function getIdempotencyRecord(key, route) {
  return queries.getIdempotencyRecord.get(key, route);
}

function saveIdempotencyRecord(key, route, reqHash, respJson, createdAt) {
  queries.saveIdempotencyRecord.run(key, route, reqHash, respJson, createdAt);
}

function insertOrderRecord(record) {
  queries.insertOrderRecord.run(
    record.id,
    record.wallet,
    record.skuId,
    record.exchange,
    record.pair,
    record.orderRef,
    record.premium,
    record.payout,
    record.status,
    record.createdAt
  );
}

function insertClaimRecord(record) {
  queries.insertClaimRecord.run(
    record.id,
    record.orderId,
    record.wallet,
    record.evidenceHash,
    record.reason,
    record.status,
    record.createdAt
  );
}

function orderExists(orderId) {
  const row = queries.orderExists.get(orderId);
  return !!row;
}

function insertPaymentRecord(record) {
  queries.insertPaymentRecord.run(
    record.id,
    record.orderId,
    record.txHash,
    record.chainId,
    record.tokenAddress,
    record.fromAddress,
    record.toAddress,
    record.amountBaseUnits,
    record.blockNumber,
    record.status,
    record.createdAt,
    record.confirmedAt,
    record.rawReceipt
  );
}

function getPaymentByTxHash(txHash) {
  return queries.getPaymentByTxHash.get(txHash);
}

function markOrderPaid(orderId, wallet, status = 'paid') {
  queries.markOrderPaid.run(status, wallet, orderId);
}

function safeParseJson(jsonString, fallback) {
  if (!jsonString) {
    return fallback;
  }
  try {
    return JSON.parse(jsonString);
  } catch (error) {
    return fallback;
  }
}

function deriveMerkleRoot(evidenceFiles) {
  const meta = safeParseJson(evidenceFiles.metaJson, {});
  const summary = safeParseJson(evidenceFiles.summaryJson, {});
  const merkle = safeParseJson(evidenceFiles.merkleJson, {});
  const candidates = [meta?.merkleRoot, merkle?.merkleRoot, summary?.merkleRoot]
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .filter((value) => value.length > 0);
  return candidates[0] ?? null;
}

function getSkuValidationRule(skuId) {
  return skuValidationRules.get(skuId) ?? { minPayoutCents: 1, maxPayoutCents: null };
}

function normalizeExchangeName(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function normalizePairSymbol(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.replace(/[^a-z0-9]/gi, '').toLowerCase();
}

function extractSummaryForValidation(summary) {
  if (!summary || typeof summary !== 'object') {
    return {};
  }

  const payoutAmountRaw = summary.payoutAmount ?? summary.claimAmount;
  const payoutAmount = Number(payoutAmountRaw);
  const notionalRaw = summary.notional ?? summary.fillSummary?.approx_notional_sum;
  const leverageRaw = summary.leverage ?? summary.fillSummary?.lever;
  const liquidationTsRaw = summary.liquidationTs ?? summary.fillSummary?.last_fill_ts;

  const beginMs = Number(summary.window?.beginMs);
  const endMs = Number(summary.window?.endMs);

  return {
    payoutAmount: Number.isFinite(payoutAmount) ? payoutAmount : null,
    payoutCurrency: typeof summary.payoutCurrency === 'string' ? summary.payoutCurrency.toUpperCase() : 'USDC',
    isLiquidated: Boolean(summary.isLiquidated),
    exchange: summary.exchange ?? summary.exchangeId ?? summary.exchangeName ?? null,
    symbol: summary.symbol ?? summary.instId ?? summary.pair ?? null,
    leverage: Number.isFinite(Number(leverageRaw)) ? Number(leverageRaw) : null,
    notional: Number.isFinite(Number(notionalRaw)) ? Number(notionalRaw) : null,
    liquidationTs: Number.isFinite(Number(liquidationTsRaw)) ? Number(liquidationTsRaw) : null,
    window:
      Number.isFinite(beginMs) || Number.isFinite(endMs)
        ? { beginMs: Number.isFinite(beginMs) ? beginMs : null, endMs: Number.isFinite(endMs) ? endMs : null }
        : null,
  };
}

// --- 证据相关函数 ---

function insertEvidenceRecord(record) {
  queries.insertEvidenceRecord.run(
    record.id,
    record.orderId,
    record.evidenceType,
    record.evidencePath,
    record.metaJson,
    record.summaryJson,
    record.merkleRoot,
    record.merkleJson,
    record.orderJson,
    record.fillsJson,
    record.instrumentJson,
    record.billsJson,
    record.verificationResultJson,
    record.accountInfoJson,
    record.liquidationOrdersJson,
    record.positionJson,
    record.tradesJson,
    record.status,
    record.importedAt
  );
}

function getEvidenceById(evidenceId) {
  return queries.getEvidenceById.get(evidenceId);
}

function getEvidenceByOrderId(orderId) {
  return queries.getEvidenceByOrderId.all(orderId);
}

function getLatestEvidenceForOrder(orderId) {
  return queries.getLatestEvidenceForOrder.get(orderId);
}

function getEvidenceByPathAndOrder(orderId, evidencePath) {
  return queries.getEvidenceByPathAndOrder.get(orderId, evidencePath);
}

function updateEvidenceStatus(evidenceId, status) {
  queries.updateEvidenceStatus.run(status, evidenceId);
}

function insertEvidenceOnchainRecord(record) {
  queries.insertEvidenceOnchainRecord.run(
    record.id,
    record.evidenceId,
    record.txHash,
    record.chainId,
    record.contractAddress,
    record.merkleRoot,
    record.evidenceHash,
    record.status,
    record.createdAt,
    record.confirmedAt
  );
}

function getEvidenceOnchainByEvidenceId(evidenceId) {
  return queries.getEvidenceOnchainByEvidenceId.get(evidenceId);
}

function getEvidenceOnchainByTxHash(txHash) {
  return queries.getEvidenceOnchainByTxHash.get(txHash);
}

function updateEvidenceOnchainStatus(recordId, status, confirmedAt) {
  queries.updateEvidenceOnchainStatus.run(status, confirmedAt, recordId);
}

function getLatestPaymentForOrder(orderId) {
  if (!orderId) {
    return null;
  }
  return queries.getLatestPaymentForOrder.get(orderId) ?? null;
}

// --- Utility functions (unchanged) ---

function canonicalise(value) {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => canonicalise(item));
  }

  const sortedKeys = Object.keys(value).sort();
  const result = {};
  for (const key of sortedKeys) {
    result[key] = canonicalise(value[key]);
  }
  return result;
}

function hashJson(payload) {
  const canonical = canonicalise(payload ?? {});
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

function isDirectPayRequestBody(body) {
  if (!DIRECT_PAY_ENABLED) {
    return false;
  }
  if (!body || typeof body !== 'object') {
    return false;
  }
  return Object.prototype.hasOwnProperty.call(body, 'amountUSDC');
}

function parseUsdcAmount(amountInput) {
  if (amountInput === null || amountInput === undefined) {
    return null;
  }
  const asString =
    typeof amountInput === 'number'
      ? amountInput.toString()
      : typeof amountInput === 'string'
        ? amountInput.trim()
        : null;

  if (!asString) {
    return null;
  }

  try {
    const baseUnits = ethers.parseUnits(asString, DIRECT_PAY_DECIMALS);
    if (baseUnits <= 0n) {
      return null;
    }
    const amountCents = Number(baseUnits / DIRECT_PAY_CENTS_FACTOR);
    return {
      baseUnits,
      cents: amountCents,
      display: Number(ethers.formatUnits(baseUnits, DIRECT_PAY_DECIMALS)),
    };
  } catch {
    return null;
  }
}

function formatUsdcAmount(baseUnits) {
  return Number(ethers.formatUnits(baseUnits, DIRECT_PAY_DECIMALS));
}

function parseUsdTestAmountToCents(input) {
  if (input === null || input === undefined) {
    return null;
  }
  const asString =
    typeof input === 'number'
      ? input.toString()
      : typeof input === 'string'
        ? input.trim()
        : null;
  if (!asString) {
    return null;
  }
  const parsed = Number(asString);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  const cents = Math.round(parsed * 100);
  return cents > 0 ? cents : null;
}

function parseTestWallet(value) {
  if (!value || typeof value !== 'string') {
    return null;
  }
  try {
    return ethers.getAddress(value.trim());
  } catch {
    return null;
  }
}

function canUseTestOverride(wallet) {
  if (!ORDER_TEST_OVERRIDE_ENABLED || !wallet) {
    return false;
  }
  if (ORDER_TEST_OVERRIDE_WALLETS.size === 0) {
    return true;
  }
  return ORDER_TEST_OVERRIDE_WALLETS.has(wallet);
}

function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) {
    return null;
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function parseStatusFilters(input, allowedSet) {
  if (!input) return [];
  const list = Array.isArray(input) ? input : String(input).split(',');
  const normalized = [];
  for (const raw of list) {
    const token = raw?.toString().trim().toLowerCase();
    if (token && allowedSet.has(token)) {
      normalized.push(token);
    }
    if (normalized.length >= 8) {
      break;
    }
  }
  return normalized;
}

function parseDateISO(value) {
  if (!value || typeof value !== 'string') {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString();
}

function normalizeAddress(address) {
  if (!address || typeof address !== 'string') {
    return null;
  }
  try {
    return ethers.getAddress(address);
  } catch {
    return null;
  }
}

function extractAddressFromTopic(topic) {
  if (!topic || typeof topic !== 'string' || topic.length < 42) {
    return null;
  }
  try {
    return ethers.getAddress(`0x${topic.slice(26)}`);
  } catch {
    return null;
  }
}

async function inspectDirectPayment(txHash) {
  if (!baseProvider) {
    const error = new Error('Base RPC provider is not configured');
    error.statusCode = 503;
    throw error;
  }

  if (typeof txHash !== 'string' || !ethers.isHexString(txHash, 32)) {
    const error = new Error('Invalid txHash');
    error.statusCode = 400;
    throw error;
  }

  const normalizedHash = txHash.toLowerCase();
  const receipt = await baseProvider.getTransactionReceipt(normalizedHash);

  if (!receipt) {
    const error = new Error('Transaction not found on Base');
    error.statusCode = 404;
    throw error;
  }

  if (receipt.status !== 1) {
    const error = new Error('Transaction execution failed');
    error.statusCode = 400;
    throw error;
  }

  if (!receipt.to || receipt.to.toLowerCase() !== DIRECT_PAY_USDC_ADDRESS.toLowerCase()) {
    const error = new Error('Transaction target is not the configured USDC token');
    error.statusCode = 400;
    throw error;
  }

  const transferLog = receipt.logs.find(
    (log) =>
      log.address?.toLowerCase() === DIRECT_PAY_USDC_ADDRESS.toLowerCase() &&
      Array.isArray(log.topics) &&
      log.topics[0] === TRANSFER_EVENT_TOPIC
  );

  if (!transferLog) {
    const error = new Error('USDC Transfer event not found in transaction logs');
    error.statusCode = 400;
    throw error;
  }

  const fromAddress = extractAddressFromTopic(transferLog.topics[1]);
  const toAddress = extractAddressFromTopic(transferLog.topics[2]);

  if (!fromAddress || !toAddress) {
    const error = new Error('Unable to decode Transfer event addresses');
    error.statusCode = 400;
    throw error;
  }

  const amountBaseUnits = BigInt(transferLog.data);

  return {
    txHash: normalizedHash,
    receipt,
    fromAddress,
    toAddress,
    amountBaseUnits,
  };
}

async function verifyDirectPayment(order, txHash) {
  const inspection = await inspectDirectPayment(txHash);

  if (inspection.toAddress.toLowerCase() !== DIRECT_PAY_RECIPIENT_ADDRESS.toLowerCase()) {
    const error = new Error('Payment recipient mismatch');
    error.statusCode = 400;
    throw error;
  }

  const expectedBaseUnits = BigInt(order.premium ?? 0) * DIRECT_PAY_CENTS_FACTOR;
  if (expectedBaseUnits > 0n && inspection.amountBaseUnits !== expectedBaseUnits) {
    const error = new Error('Payment amount mismatch');
    error.statusCode = 400;
    throw error;
  }

  const storedWallet = normalizeAddress(order.wallet);
  if (storedWallet && storedWallet.toLowerCase() !== inspection.fromAddress.toLowerCase()) {
    const error = new Error('Payment wallet does not match the order');
    error.statusCode = 400;
    throw error;
  }

  return inspection;
}

function appendLog(entry) {
  const line = JSON.stringify(entry);
  fs.appendFileSync(LOG_PATH, `${line}\n`, { encoding: 'utf8' });
}

// --- Express App Setup (mostly unchanged) ---

const allowedOriginTokens = ALLOW_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

function buildCorsOptions() {
  return {
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (allowedOriginTokens.includes('*') || allowedOriginTokens.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ALLOWED_HEADERS,
    exposedHeaders: [],
    credentials: true,
    preflightContinue: false,
    optionsSuccessStatus: 204,
    maxAge: 600,
  };
}

const app = express();
const corsOptions = buildCorsOptions();

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Headers', ALLOWED_HEADERS.join(', '));
  next();
});

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  const reqId = crypto.randomUUID();
  const startTime = process.hrtime.bigint();
  res.locals.reqId = reqId;
  res.locals.startTime = startTime;
  res.locals.logContext = {};

  res.on('finish', () => {
    const latencyNs = process.hrtime.bigint() - startTime;
    const latencyMs = Number(latencyNs / BigInt(1e6));
    const logEntry = {
      ts: new Date().toISOString(),
      level: res.statusCode >= 500 ? 'error' : 'info',
      reqId,
      route: req.path,
      wallet: res.locals.logContext.wallet ?? null,
      orderId: res.locals.logContext.orderId ?? null,
      claimId: res.locals.logContext.claimId ?? null,
      skuId: res.locals.logContext.skuId ?? null,
      idempoKey: res.locals.logContext.idempoKey ?? null,
      httpStatus: res.statusCode,
      latencyMs,
      msg: res.locals.logContext.msg ?? res.statusMessage ?? 'ok',
    };
    appendLog(logEntry);
  });

  next();
});

// --- Routes (logic is now secure) ---

const baseSkus = [
  { id: 'DAY_24H_FIXED', title: 'DAY_24H_FIXED', premium: 1, payout: 100000, exchange: 'binance' },
  { id: 'DAY_24H_OKX', title: 'DAY_24H_OKX', premium: 1, payout: 80000, exchange: 'okx' },
];

const SKU_PREMIUM_OVERRIDE_CENTS = (() => {
  const overrideValue = process.env.SKU_TEST_PREMIUM_USDC;
  if (!overrideValue) {
    return null;
  }
  const cents = parseUsdTestAmountToCents(overrideValue);
  if (!cents) {
    console.warn('[skus] Invalid SKU_TEST_PREMIUM_USDC value, ignoring override');
    return null;
  }
  console.warn(`[skus] Premium override active: $${(cents / 100).toFixed(2)} USDC`);
  return cents;
})();

const skus = baseSkus.map((sku) => ({
  ...sku,
  premium: SKU_PREMIUM_OVERRIDE_CENTS ?? sku.premium,
}));

const skuValidationRules = new Map(
  skus.map((sku) => [
    sku.id,
    {
      minPayoutCents: Number.isFinite(sku.premium) ? Math.max(1, Number(sku.premium)) : 1,
      maxPayoutCents: Number.isFinite(sku.payout) && sku.payout > 0 ? Number(sku.payout) : null,
    },
  ]),
);

const VALID_EVIDENCE_STATUSES = new Set(['imported', 'onchain_confirmed', 'onchain_pending']);

const ALLOWED_PAYMENT_METHODS = new Set(['card', 'wallet', 'usdc']);
const CLAIMABLE_ORDER_STATUSES = new Set(['active', 'liquidated']);

function handleDirectPayOrder(req, res, next) {
  if (!DIRECT_PAY_ENABLED) {
    const error = new Error('Direct USDC payment flow is disabled');
    error.statusCode = 503;
    return next(error);
  }

  const { skuId, amountUSDC, wallet, memo } = req.body ?? {};
  const normalizedWallet = normalizeAddress(wallet);

  if (!skuId || !normalizedWallet) {
    const error = new Error('Missing skuId or wallet address');
    error.statusCode = 400;
    return next(error);
  }

  const parsedAmount = parseUsdcAmount(amountUSDC);
  if (!parsedAmount) {
    const error = new Error('Invalid amountUSDC value');
    error.statusCode = 400;
    return next(error);
  }

  const now = new Date().toISOString();
  const orderId = crypto.randomUUID();
  const orderRef = `direct-${orderId.slice(0, 8)}`;

  try {
    insertOrderRecord({
      id: orderId,
      wallet: normalizedWallet,
      skuId,
      exchange: 'base',
      pair: 'USDC',
      orderRef,
      premium: parsedAmount.cents,
      payout: parsedAmount.cents,
      status: 'pending_payment',
      createdAt: now,
    });

    res.locals.logContext = {
      ...res.locals.logContext,
      orderId,
      wallet: normalizedWallet,
      skuId,
      msg: 'direct order created',
    };

    res.status(201).json({
      orderId,
      status: 'pending_payment',
      skuId,
      wallet: normalizedWallet,
      amountUSDC: parsedAmount.display,
      decimals: DIRECT_PAY_DECIMALS,
      chainId: DIRECT_PAY_CHAIN_ID,
      usdcToken: DIRECT_PAY_USDC_ADDRESS,
      merchantAddress: DIRECT_PAY_RECIPIENT_ADDRESS,
      memo: memo ?? undefined,
      instructions: {
        switchChain: '0x2105',
        token: DIRECT_PAY_USDC_ADDRESS,
        recipient: DIRECT_PAY_RECIPIENT_ADDRESS,
        amount: parsedAmount.display,
      },
      createdAt: now,
    });
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
}

app.get('/healthz', (req, res) => {
  res.json({
    status: 'ok',
    payoutMode: PAYOUT_MODE,
    defaultPayoutAddress: DEFAULT_PAYOUT_ADDRESS,
    timestamp: new Date().toISOString(),
  });
});

app.get('/catalog/skus', (req, res) => {
  res.json(skus);
});

app.post('/orders', (req, res, next) => {
  if (isDirectPayRequestBody(req.body)) {
    return handleDirectPayOrder(req, res, next);
  }

  const idempoKey = req.headers['idempotency-key'];
  res.locals.logContext.idempoKey = idempoKey ?? null;

  if (!idempoKey) {
    const error = new Error('Missing idempotency key');
    error.statusCode = 400;
    return next(error);
  }

  const {
    skuId,
    exchange,
    pair,
    orderRef,
    wallet,
    paymentMethod,
  } = req.body ?? {};

  const normalizedWallet = normalizeAddress(wallet);
  const sanitizedExchange = typeof exchange === 'string' ? exchange.trim() : '';
  const sanitizedPair = typeof pair === 'string' ? pair.trim().toUpperCase() : '';
  const sanitizedOrderRef = typeof orderRef === 'string' ? orderRef.trim() : '';
  const normalizedPaymentMethod = typeof paymentMethod === 'string' ? paymentMethod.toLowerCase() : '';

  if (!skuId || !sanitizedExchange || !sanitizedPair || !sanitizedOrderRef || !normalizedPaymentMethod) {
    const error = new Error('Missing required fields');
    error.statusCode = 400;
    return next(error);
  }

  if (!normalizedWallet) {
    const error = new Error('Invalid wallet address');
    error.statusCode = 400;
    return next(error);
  }

  if (!ALLOWED_PAYMENT_METHODS.has(normalizedPaymentMethod)) {
    const error = new Error('Unsupported payment method');
    error.statusCode = 400;
    return next(error);
  }

  const matchedSku = skus.find((sku) => sku.id === skuId);
  if (!matchedSku) {
    const error = new Error('Invalid skuId');
    error.statusCode = 400;
    return next(error);
  }

  let premiumCents = matchedSku.premium;
  let payoutCents = matchedSku.payout;

  const testOverrideAllowed = canUseTestOverride(normalizedWallet) && normalizedPaymentMethod === 'usdc';
  if (testOverrideAllowed) {
    const overridePremium = parseUsdTestAmountToCents(req.body?.testPremiumUSDC);
    if (overridePremium !== null) {
      premiumCents = Math.min(Math.max(overridePremium, 1), ORDER_TEST_OVERRIDE_MAX_CENTS);
    }
    const overridePayout = parseUsdTestAmountToCents(req.body?.testPayoutUSDC);
    if (overridePayout !== null) {
      payoutCents = Math.min(Math.max(overridePayout, premiumCents), ORDER_TEST_OVERRIDE_MAX_CENTS);
    }
  }

  if (premiumCents <= 0) {
    const error = new Error('Invalid premium value');
    error.statusCode = 400;
    return next(error);
  }

  const now = new Date().toISOString();
  const reqHash = hashJson({
    skuId,
    exchange: sanitizedExchange,
    pair: sanitizedPair,
    orderRef: sanitizedOrderRef,
    wallet: normalizedWallet,
    premium: premiumCents,
    payout: payoutCents,
    paymentMethod: normalizedPaymentMethod,
  });
  
  try {
    const existing = getIdempotencyRecord(idempoKey, '/orders');
    if (existing) {
      if (existing.reqHash !== reqHash) {
        const conflict = new Error('Idempotency key conflict');
        conflict.statusCode = 409;
        conflict.details = { route: '/orders', idempoKey };
        return next(conflict);
      }
      const replay = JSON.parse(existing.respJson);
      res.status(200).json(replay);
      res.locals.logContext = {
        ...res.locals.logContext,
        orderId: replay.orderId,
        wallet: normalizedWallet,
        skuId,
        msg: 'idempotent replay',
      };
      return;
    }
    const orderId = crypto.randomUUID();
    const responsePayload = {
      orderId,
      status: 'created',
      createdAt: now,
    };
    
    const transaction = db.transaction(() => {
      insertOrderRecord({
        id: orderId,
        wallet: normalizedWallet,
        skuId,
        exchange: sanitizedExchange,
        pair: sanitizedPair,
        orderRef: sanitizedOrderRef,
        premium: premiumCents,
        payout: payoutCents,
        status: 'created',
        createdAt: now,
      });
      saveIdempotencyRecord(idempoKey, '/orders', reqHash, JSON.stringify(responsePayload), now);
    });
    transaction();

    res.locals.logContext = {
      ...res.locals.logContext,
      orderId,
      wallet: normalizedWallet,
      skuId,
      msg: testOverrideAllowed ? 'order created (test premium)' : 'order created',
    };

    res.status(201).json(responsePayload);
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
});

app.post('/orders/confirm', async (req, res, next) => {
  if (!DIRECT_PAY_ENABLED) {
    const error = new Error('Direct payment confirmation is disabled');
    error.statusCode = 503;
    return next(error);
  }

  const { orderId, txHash, wallet } = req.body ?? {};
  res.locals.logContext.orderId = orderId ?? null;
  const normalizedWallet = normalizeAddress(wallet);

  if (!orderId || !txHash) {
    const error = new Error('Missing orderId or txHash');
    error.statusCode = 400;
    return next(error);
  }

  try {
    const order = queries.getOrderById.get(orderId);
    if (!order) {
      const error = new Error('Order not found');
      error.statusCode = 404;
      return next(error);
    }

    if (order.exchange !== 'base') {
      const error = new Error('Order is not eligible for direct USDC confirmation');
      error.statusCode = 400;
      return next(error);
    }

    const normalizedTxHash = txHash.toLowerCase();
    const existingPayment = getPaymentByTxHash(normalizedTxHash);
    if (existingPayment) {
      res.locals.logContext = {
        ...res.locals.logContext,
        paymentId: existingPayment.id,
        wallet: existingPayment.fromAddress,
        msg: 'payment already confirmed',
      };
      return res.status(200).json({
        orderId,
        status: 'paid',
        txHash: existingPayment.txHash,
        amountUSDC: formatUsdcAmount(BigInt(existingPayment.amountBaseUnits)),
        wallet: existingPayment.fromAddress,
        merchantAddress: existingPayment.toAddress,
        chainId: Number(existingPayment.chainId),
        tokenAddress: existingPayment.tokenAddress,
        blockNumber: existingPayment.blockNumber,
        confirmedAt: existingPayment.confirmedAt,
      });
    }

    if (normalizedWallet && order.wallet && normalizeAddress(order.wallet) !== normalizedWallet) {
      const error = new Error('Wallet does not match the order');
      error.statusCode = 400;
      return next(error);
    }

    const inspection = await verifyDirectPayment(order, normalizedTxHash);

    const paymentRecord = {
      id: crypto.randomUUID(),
      orderId,
      txHash: inspection.txHash,
      chainId: String(DIRECT_PAY_CHAIN_ID),
      tokenAddress: DIRECT_PAY_USDC_ADDRESS,
      fromAddress: inspection.fromAddress,
      toAddress: inspection.toAddress,
      amountBaseUnits: inspection.amountBaseUnits.toString(),
      blockNumber: inspection.receipt.blockNumber ?? null,
      status: 'confirmed',
      createdAt: new Date().toISOString(),
      confirmedAt: new Date().toISOString(),
      rawReceipt: JSON.stringify(inspection.receipt),
    };

    insertPaymentRecord(paymentRecord);
    markOrderPaid(orderId, inspection.fromAddress, 'paid');

    res.locals.logContext = {
      ...res.locals.logContext,
      paymentId: paymentRecord.id,
      wallet: inspection.fromAddress,
      msg: 'order payment confirmed',
    };

    res.status(200).json({
      orderId,
      status: 'paid',
      txHash: inspection.txHash,
      amountUSDC: formatUsdcAmount(inspection.amountBaseUnits),
      wallet: inspection.fromAddress,
      merchantAddress: inspection.toAddress,
      chainId: DIRECT_PAY_CHAIN_ID,
      tokenAddress: DIRECT_PAY_USDC_ADDRESS,
      blockNumber: inspection.receipt.blockNumber ?? null,
      confirmedAt: paymentRecord.confirmedAt,
    });
  } catch (error) {
    return next(error);
  }
});

// Get order history for a specific wallet with pagination and filters
app.get('/orders/history', (req, res, next) => {
  const { wallet, status, search, from, to, page = '1', pageSize = '20' } = req.query;

  if (!wallet || typeof wallet !== 'string') {
    const error = new Error('Missing wallet address');
    error.statusCode = 400;
    return next(error);
  }

  const normalizedWallet = normalizeAddress(wallet);
  if (!normalizedWallet) {
    const error = new Error('Invalid wallet address');
    error.statusCode = 400;
    return next(error);
  }

  const allowedStatuses = new Set(['created', 'pending', 'pending_payment', 'paid', 'active', 'expired', 'liquidated', 'claimed']);
  const parsedStatuses = parseStatusFilters(status, allowedStatuses);
  const parsedSearch = typeof search === 'string' ? search.trim().toLowerCase() : '';
  const parsedFrom = parseDateISO(from);
  const parsedTo = parseDateISO(to);
  const pageNumber = clampNumber(parseInt(String(page), 10), 1, 1000) || 1;
  const pageSizeNumber = clampNumber(parseInt(String(pageSize), 10), 1, 100) || 20;
  const offset = (pageNumber - 1) * pageSizeNumber;

  const clauses = ['wallet = ?'];
  const params = [normalizedWallet];

  if (parsedStatuses.length) {
    clauses.push(`status IN (${parsedStatuses.map(() => '?').join(',')})`);
    params.push(...parsedStatuses);
  }

  if (parsedSearch) {
    clauses.push('(LOWER(orderRef) LIKE ? OR LOWER(id) LIKE ?)');
    const likeValue = `%${parsedSearch}%`;
    params.push(likeValue, likeValue);
  }

  if (parsedFrom) {
    clauses.push('createdAt >= ?');
    params.push(parsedFrom);
  }

  if (parsedTo) {
    clauses.push('createdAt <= ?');
    params.push(parsedTo);
  }

  const whereClause = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

  try {
    const totalRow = db.prepare(`SELECT COUNT(*) as count FROM orders ${whereClause}`).get(...params);
    const total = Number(totalRow?.count ?? 0);

    const rows = db
      .prepare(
        `SELECT * FROM orders ${whereClause} ORDER BY datetime(createdAt) DESC LIMIT ? OFFSET ?`
      )
      .all(...params, pageSizeNumber, offset);

    const enriched = rows.map((order) => {
      const payment = getLatestPaymentForOrder(order.id);
      return {
        ...order,
        premium: Number(order.premium ?? 0),
        payout: Number(order.payout ?? 0),
        latestPayment: payment
          ? {
              txHash: payment.txHash,
              status: payment.status,
              chainId: Number(payment.chainId),
              tokenAddress: payment.tokenAddress,
              amountUSDC: formatUsdcAmount(BigInt(payment.amountBaseUnits)),
              blockNumber: payment.blockNumber ?? null,
              confirmedAt: payment.confirmedAt ?? null,
              createdAt: payment.createdAt ?? null,
            }
          : null,
      };
    });

    res.status(200).json({
      meta: {
        wallet: normalizedWallet,
        page: pageNumber,
        pageSize: pageSizeNumber,
        total,
        hasNext: offset + enriched.length < total,
        status: parsedStatuses,
        search: parsedSearch || undefined,
        from: parsedFrom ?? undefined,
        to: parsedTo ?? undefined,
      },
      items: enriched,
    });
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
});

// Verify whether an order is eligible for claim
app.all('/claims/verify', (req, res, next) => {
  const payload = req.method === 'GET' ? req.query : (req.body ?? {});
  const { wallet, orderId, orderRef, exchange } = payload;

  if (!wallet || typeof wallet !== 'string') {
    const error = new Error('Missing wallet address');
    error.statusCode = 400;
    return next(error);
  }

  if ((!orderId || typeof orderId !== 'string') && (!orderRef || typeof orderRef !== 'string')) {
    const error = new Error('Missing orderId/orderRef');
    error.statusCode = 400;
    return next(error);
  }

  const normalizedWallet = normalizeAddress(wallet);
  if (!normalizedWallet) {
    const error = new Error('Invalid wallet address');
    error.statusCode = 400;
    return next(error);
  }

  try {
    const lookupValue = typeof orderId === 'string' ? orderId : orderRef;
    let order = queries.getOrderById.get(lookupValue);
    if (!order) {
      order = queries.getOrderByRef.get(lookupValue);
    }

    if (!order) {
      const error = new Error('Order not found');
      error.statusCode = 404;
      return next(error);
    }

    const storedWallet = normalizeAddress(order.wallet);
    if (!storedWallet || storedWallet.toLowerCase() !== normalizedWallet.toLowerCase()) {
      const error = new Error('Order does not belong to the wallet');
      error.statusCode = 403;
      return next(error);
    }

    const normalizedExchangeFilter =
      typeof exchange === 'string' && exchange.trim()
        ? exchange.trim().toLowerCase()
        : null;
    if (
      normalizedExchangeFilter &&
      (order.exchange ?? '').toLowerCase() !== normalizedExchangeFilter
    ) {
      const error = new Error('Order exchange does not match the request');
      error.statusCode = 409;
      return next(error);
    }

    const payment = getLatestPaymentForOrder(order.id);
    const normalizedStatus = (order.status ?? '').toLowerCase();
    const isClaimable = CLAIMABLE_ORDER_STATUSES.has(normalizedStatus);
    const evidence = getLatestEvidenceForOrder(order.id);
    const fallbackValidation = {
      eligible: false,
      reasons: ['未找到关联的证据数据'],
      computed: {
        skuId: order.skuId ?? null,
        payoutAmount: null,
        payoutAmountCents: null,
        payoutCurrency: null,
        exchange: null,
        symbol: null,
        leverage: null,
        notional: null,
        liquidationTs: null,
      },
    };
    const validation = evidence
      ? validateEvidenceForClaim({ claim: null, order, evidence })
      : fallbackValidation;

    const responsePayload = {
      orderId: order.id,
      orderRef: order.orderRef,
      wallet: storedWallet,
      exchange: order.exchange,
      pair: order.pair,
      status: order.status,
      premium: Number(order.premium ?? 0),
      payout: Number(order.payout ?? 0),
      createdAt: order.createdAt,
      isClaimable,
      claimableReason: isClaimable ? '订单状态允许提交理赔' : '订单状态尚未达到理赔条件',
      latestPayment: payment
        ? {
            txHash: payment.txHash,
            status: payment.status,
            chainId: Number(payment.chainId),
            tokenAddress: payment.tokenAddress,
            amountUSDC: formatUsdcAmount(BigInt(payment.amountBaseUnits)),
            blockNumber: payment.blockNumber ?? null,
            confirmedAt: payment.confirmedAt ?? null,
            createdAt: payment.createdAt ?? null,
          }
        : null,
      validation,
    };

    res.status(200).json(responsePayload);
  } catch (error) {
    error.statusCode = error.statusCode ?? 500;
    return next(error);
  }
});

app.post('/claim', (req, res, next) => {
  const idempoKey = req.headers['idempotency-key'];
  res.locals.logContext.idempoKey = idempoKey ?? null;

  const { orderId, wallet, evidenceHash, reason } = req.body ?? {};

  if (!orderId || !wallet || !evidenceHash) {
    const error = new Error('Missing required fields');
    error.statusCode = 400;
    return next(error);
  }

  try {
    if (!orderExists(orderId)) {
      const error = new Error('Order not found');
      error.statusCode = 404;
      return next(error);
    }

    const now = new Date().toISOString();
    const claimId = crypto.randomUUID();
    const responsePayload = {
      claimId,
      status: 'received',
      createdAt: now,
    };

    const reqHash = hashJson({ orderId, wallet, evidenceHash, reason });
    if (idempoKey && typeof idempoKey === 'string') {
      const existing = getIdempotencyRecord(idempoKey, '/claim');
      if (existing) {
        if (existing.reqHash !== reqHash) {
          const conflict = new Error('Idempotency key conflict');
          conflict.statusCode = 409;
          conflict.details = { route: '/claim', idempoKey };
          return next(conflict);
        }
        const replay = JSON.parse(existing.respJson);
        res.status(200).json(replay);
        res.locals.logContext = {
          ...res.locals.logContext,
          orderId,
          claimId: replay.claimId,
          wallet,
          msg: 'idempotent replay',
        };
        return;
      }
    }

    const transaction = db.transaction(() => {
      insertClaimRecord({
        id: claimId,
        orderId,
        wallet,
        evidenceHash,
        reason: reason ?? 'liquidation',
        status: 'received',
        createdAt: now,
      });
      if (idempoKey && typeof idempoKey === 'string') {
        saveIdempotencyRecord(idempoKey, '/claim', reqHash, JSON.stringify(responsePayload), now);
      }
    });
    transaction();

    res.locals.logContext = {
      ...res.locals.logContext,
      orderId,
      claimId,
      wallet,
      msg: 'claim received',
    };

    res.status(201).json(responsePayload);
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
});

// 理赔状态查询接口
app.get('/claim/:claimId', (req, res, next) => {
  const { claimId } = req.params;
  res.locals.logContext.claimId = claimId;

  if (!claimId) {
    const error = new Error('Missing claimId parameter');
    error.statusCode = 400;
    return next(error);
  }

  try {
    const claimWithOrder = queries.getClaimWithOrder.get(claimId);
    
    if (!claimWithOrder) {
      const error = new Error('Claim not found');
      error.statusCode = 404;
      return next(error);
    }

    // 构建响应数据
    const responsePayload = {
      claimId: claimWithOrder.claimId,
      status: claimWithOrder.status,
      orderId: claimWithOrder.orderId,
      wallet: claimWithOrder.wallet,
      evidenceHash: claimWithOrder.evidenceHash,
      reason: claimWithOrder.reason,
      createdAt: claimWithOrder.createdAt,
      payoutAmount: claimWithOrder.payoutAmount,
      skuId: claimWithOrder.skuId,
      exchange: claimWithOrder.exchange,
      pair: claimWithOrder.pair,
      orderRef: claimWithOrder.orderRef,
      premium: claimWithOrder.premium
    };

    res.locals.logContext = {
      ...res.locals.logContext,
      wallet: claimWithOrder.wallet,
      orderId: claimWithOrder.orderId,
      msg: 'claim status retrieved',
    };

    res.status(200).json(responsePayload);
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
});

// 订单验证接口 - 调用日本服务器进行验证
app.post('/verify/order', async (req, res, next) => {
  const { exchange, pair, orderRef, wallet } = req.body ?? {};
  res.locals.logContext.wallet = wallet;

  if (!exchange || !pair || !orderRef || !wallet) {
    const error = new Error('Missing required fields: exchange, pair, orderRef, wallet');
    error.statusCode = 400;
    return next(error);
  }

  try {
    // 调用日本服务器进行订单验证
    const jpVerifyUrl = process.env.JP_VERIFY_URL ?? 'http://localhost:8788';
    const response = await fetch(`${jpVerifyUrl}/verify/order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        exchange,
        pair,
        orderRef,
        wallet,
      }),
    });

    if (!response.ok) {
      const error = new Error(`Japanese verification server returned ${response.status}`);
      error.statusCode = 502; // Bad Gateway
      return next(error);
    }

    const jpResponse = await response.json();
    
    // 构建美国后端格式的响应
    const responsePayload = {
      isValid: jpResponse.status === 'ok',
      orderRef,
      wallet,
      exchange,
      pair,
      orderDetails: jpResponse.parsed ? {
        status: 'verified',
        side: jpResponse.parsed.side,
        quantity: jpResponse.parsed.qty ? parseFloat(jpResponse.parsed.qty) : undefined,
        price: jpResponse.parsed.avgPx ? parseFloat(jpResponse.parsed.avgPx) : undefined,
        liquidationPrice: jpResponse.parsed.liqPx ? parseFloat(jpResponse.parsed.liqPx) : undefined,
        timestamp: new Date().toISOString(),
      } : undefined,
      errorMessage: jpResponse.status === 'fail' ? '订单验证失败' : undefined,
      evidenceHint: jpResponse.evidenceHint,
      timestamp: new Date().toISOString(),
    };

    res.locals.logContext = {
      ...res.locals.logContext,
      msg: 'order verification completed',
    };

    res.status(200).json(responsePayload);
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
});

// 理赔验证接口
app.post('/verify/claim', (req, res, next) => {
  const { claimId, orderRef, wallet } = req.body ?? {};
  res.locals.logContext.claimId = claimId;
  res.locals.logContext.wallet = wallet;

  if (!claimId || !orderRef || !wallet) {
    const error = new Error('Missing required fields: claimId, orderRef, wallet');
    error.statusCode = 400;
    return next(error);
  }

  try {
    // 查询理赔状态
    const claimWithOrder = queries.getClaimWithOrder.get(claimId);
    
    if (!claimWithOrder) {
      const error = new Error('Claim not found');
      error.statusCode = 404;
      return next(error);
    }

    // 构建响应数据
    const responsePayload = {
      isValid: claimWithOrder.status === 'approved',
      claimId,
      orderRef,
      wallet,
      claimStatus: claimWithOrder.status,
      payoutAmount: claimWithOrder.payoutAmount,
      payoutCurrency: 'USDC',
      payoutStatus: claimWithOrder.status === 'approved' ? 'pending' : 'none',
      errorMessage: claimWithOrder.status === 'rejected' ? claimWithOrder.reason : undefined,
      timestamp: new Date().toISOString(),
    };

    res.locals.logContext = {
      ...res.locals.logContext,
      msg: 'claim verification completed',
    };

    res.status(200).json(responsePayload);
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
});

// 理赔状态查询接口（兼容前端verification.ts）
app.get('/claims/:claimId/status', (req, res, next) => {
  const { claimId } = req.params;
  res.locals.logContext.claimId = claimId;

  if (!claimId) {
    const error = new Error('Missing claimId parameter');
    error.statusCode = 400;
    return next(error);
  }

  try {
    const claimWithOrder = queries.getClaimWithOrder.get(claimId);
    
    if (!claimWithOrder) {
      const error = new Error('Claim not found');
      error.statusCode = 404;
      return next(error);
    }

    // 构建响应数据
    const responsePayload = {
      isValid: claimWithOrder.status === 'approved',
      claimId,
      orderRef: claimWithOrder.orderRef,
      wallet: claimWithOrder.wallet,
      claimStatus: claimWithOrder.status,
      payoutAmount: claimWithOrder.payoutAmount,
      payoutCurrency: 'USDC',
      payoutStatus: claimWithOrder.status === 'approved' ? 'pending' : 'none',
      errorMessage: claimWithOrder.status === 'rejected' ? claimWithOrder.reason : undefined,
      timestamp: new Date().toISOString(),
    };

    res.locals.logContext = {
      ...res.locals.logContext,
      wallet: claimWithOrder.wallet,
      orderId: claimWithOrder.orderId,
      msg: 'claim status retrieved',
    };

    res.status(200).json(responsePayload);
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
});

// --- Blockchain / Payout Setup ---
const PAYOUT_PRIVATE_KEY = process.env.PAYOUT_PRIVATE_KEY;

// Minimal ABI for the payout function. Replace with your actual contract ABI.
const contractAbi = [
  "function payout(address recipient, uint256 amount) external",
];

let payoutWallet;
let liqpassContract;

if (PAYOUT_PRIVATE_KEY) {
  try {
    const provider = new ethers.JsonRpcProvider(BASE_RPC_URL);
    payoutWallet = new ethers.Wallet(PAYOUT_PRIVATE_KEY, provider);
    liqpassContract = new ethers.Contract(CONTRACT_ADDRESS, contractAbi, payoutWallet);
    console.log(`[OK] Payout wallet initialized for address: ${payoutWallet.address}`);
    console.log(`[OK] Connected to LiqPass contract at: ${CONTRACT_ADDRESS}`);
  } catch (error) {
    console.error('[CRITICAL] Failed to initialize payout wallet or contract:', error.message);
    payoutWallet = null;
    liqpassContract = null;
  }
} else {
  console.warn('[WARN] PAYOUT_PRIVATE_KEY not set. On-chain payouts are disabled.');
}

import ccxt from 'ccxt';

// --- Exchange Client Initialization ---
const exchanges = {};
if (process.env.BINANCE_API_KEY && process.env.BINANCE_SECRET_KEY) {
  exchanges.binance = new ccxt.binance({
    apiKey: process.env.BINANCE_API_KEY,
    secret: process.env.BINANCE_SECRET_KEY,
  });
}
if (process.env.OKX_API_KEY && process.env.OKX_SECRET_KEY) {
  exchanges.okx = new ccxt.okx({
    apiKey: process.env.OKX_API_KEY,
    secret: process.env.OKX_SECRET_KEY,
    password: process.env.OKX_PASSPHRASE,
  });
}

// --- 证据导入和上链相关路由 ---

// 证据导入API
app.post('/admin/evidence/import', async (req, res, next) => {
  const { evidencePath, dir, orderId } = req.body ?? {};
  res.locals.logContext.orderId = orderId;

  const requestedPath = evidencePath ?? dir;

  if (!requestedPath || !orderId) {
    return res.status(400).json({
      message: 'evidencePath/dir 和 orderId 是必填参数',
      statusCode: 400
    });
  }

  // 检查订单是否存在
  const order = queries.getOrderById.get(orderId);
  if (!order) {
    return res.status(404).json({
      message: '订单不存在',
      statusCode: 404
    });
  }

  const normalizedEvidencePath = path.resolve(requestedPath);

  // 检查证据目录是否存在
  if (!fs.existsSync(normalizedEvidencePath)) {
    return res.status(404).json({
      message: '证据目录不存在',
      statusCode: 404
    });
  }

  try {
    const importResult = await importEvidenceData(normalizedEvidencePath, orderId);
    let onchainRecord = null;

    if (AUTO_ONCHAIN_ENABLED) {
      try {
        const evidenceRecord = importResult.record ?? getEvidenceById(importResult.id);
        onchainRecord = await ensureEvidenceOnchain(evidenceRecord);
      } catch (autoError) {
        console.warn('[auto-onchain] 自动上链失败:', autoError.message);
      }
    }

    res.json({
      message: importResult.alreadyImported ? '证据已存在' : '证据导入成功',
      evidenceId: importResult.id,
      alreadyImported: importResult.alreadyImported,
      autoOnchain: AUTO_ONCHAIN_ENABLED,
      onchainRecord,
      statusCode: 200
    });
  } catch (error) {
    console.error('证据导入失败:', error);
    res.status(500).json({
      message: '证据导入失败: ' + error.message,
      statusCode: 500
    });
  }
});

// 证据上链API
app.post('/admin/evidence/:evidenceId/onchain', async (req, res) => {
  const { evidenceId } = req.params;
  
  if (!evidenceId) {
    return res.status(400).json({
      message: 'evidenceId是必填参数',
      statusCode: 400
    });
  }
  
  // 检查证据是否存在
  const evidence = getEvidenceById(evidenceId);
  if (!evidence) {
    return res.status(404).json({
      message: '证据不存在',
      statusCode: 404
    });
  }
  
  // 检查证据是否已经上链
  const existingOnchain = getEvidenceOnchainByEvidenceId(evidenceId);
  if (existingOnchain) {
    return res.json({
      message: '证据已经上链',
      onchainRecord: existingOnchain,
      statusCode: 200
    });
  }
  
  try {
    const onchainRecord = await ensureEvidenceOnchain(evidence);
    
    res.json({
      message: '证据上链成功',
      onchainRecord,
      statusCode: 200
    });
  } catch (error) {
    console.error('证据上链失败:', error);
    res.status(500).json({
      message: '证据上链失败: ' + error.message,
      statusCode: 500
    });
  }
});

// 获取证据详情
app.get('/admin/evidence/:evidenceId', (req, res, next) => {
  const { evidenceId } = req.params;
  res.locals.logContext.evidenceId = evidenceId;

  try {
    const evidence = getEvidenceById(evidenceId);
    if (!evidence) {
      return res.status(404).json({ message: '证据不存在' });
    }

    const onchainRecord = getEvidenceOnchainByEvidenceId(evidenceId);
    
    res.status(200).json({ 
      evidence: {
        ...evidence,
        onchain: onchainRecord
      }
    });
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
});

// --- Admin Routes ---

// WARNING: These endpoints are for admin use only and should be protected by a firewall or proper auth middleware.

app.get('/admin/claims/pending', (req, res, next) => {
  try {
    const pendingClaims = db.prepare("SELECT * FROM claims WHERE status = 'received' ORDER BY createdAt DESC").all();
    res.status(200).json(pendingClaims);
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
});

app.post('/admin/claims/:id/verify', async (req, res, next) => {
  const { id } = req.params;
  res.locals.logContext.claimId = id;

  try {
    const claim = queries.getClaimById.get(id);
    if (!claim) {
      return res.status(404).json({ message: 'Claim not found' });
    }

    const order = queries.getOrderById.get(claim.orderId);
    if (!order) {
      return res.status(404).json({ message: 'Associated order not found' });
    }

    const exchangeClient = exchanges[order.exchange.toLowerCase()];
    if (!exchangeClient) {
      return res.status(400).json({ message: `Exchange '${order.exchange}' not configured or supported.` });
    }

    // This verification logic is adapted from the verify-claims.js script
    const symbol = order.pair.replace('USDT', '/USDT');
    const since = new Date(order.createdAt).getTime();
    const trades = await exchangeClient.fetchMyTrades(symbol, since, 50);

    res.status(200).json({ claim, order, trades });

  } catch (error) {
    console.error(`[ERROR] Verification for claim ${id} failed:`, error);
    error.statusCode = 500;
    return next(error);
  }
});

app.post('/admin/claims/:id/approve', (req, res, next) => {
  const { id } = req.params;
  const { reason } = req.body ?? { reason: 'Manually approved by admin' };
  res.locals.logContext.claimId = id;

  try {
    const result = queries.updateClaimStatus.run('approved', reason, id);
    if (result.changes === 0) {
      return res.status(404).json({ message: 'Claim not found or status unchanged.' });
    }
    res.status(200).json({ message: `Claim ${id} approved.` });
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
});

app.post('/admin/claims/:id/reject', (req, res, next) => {
  const { id } = req.params;
  const { reason } = req.body ?? { reason: 'Manually rejected by admin' };
  res.locals.logContext.claimId = id;

  try {
    const result = queries.updateClaimStatus.run('rejected', reason, id);
    if (result.changes === 0) {
      return res.status(404).json({ message: 'Claim not found or status unchanged.' });
    }
    res.status(200).json({ message: `Claim ${id} rejected.` });
  } catch (error) {
    error.statusCode = 500;
    return next(error);
  }
});

app.post('/admin/payout', async (req, res, next) => {
  const { claimId } = req.body ?? {};
  res.locals.logContext.claimId = claimId;

  if (!claimId) {
    const error = new Error('Missing claimId');
    error.statusCode = 400;
    return next(error);
  }

  if (!payoutWallet || !liqpassContract) {
    const error = new Error('Payout system is not configured or initialized.');
    error.statusCode = 503; // Service Unavailable
    return next(error);
  }

  try {
    const claim = queries.getClaimById.get(claimId);
    if (!claim) {
      const error = new Error('Claim not found');
      error.statusCode = 404;
      return next(error);
    }

    if (claim.status !== 'approved') {
      const error = new Error(`Cannot process claim with status '${claim.status}'`);
      error.statusCode = 409; // Conflict
      return next(error);
    }

    const order = queries.getOrderById.get(claim.orderId);
    if (!order) {
      const error = new Error('Original order not found for claim');
      error.statusCode = 500;
      return next(error);
    }

    // The payout value in the DB is in cents (e.g., 100000 for $1000).
    // We assume the target USDC contract uses 6 decimals.
    // So, we convert cents to dollars, then dollars to the smallest unit of USDC.
    const payoutInCents = BigInt(order.payout);
    const payoutInBaseUnits = payoutInCents * BigInt(10 ** 4); // (payout / 100) * (10 ** 6)

    console.log(`Processing payout for claim ${claimId}: To ${order.wallet}, Amount: ${payoutInBaseUnits.toString()} (USDC units)`);

    // Send the transaction
    const tx = await liqpassContract.payout(order.wallet, payoutInBaseUnits);
    console.log(`  - Payout transaction sent. Hash: ${tx.hash}`);

    // Update the database immediately
    const reason = `Paid via tx: ${tx.hash}`;
    queries.updateClaimStatus.run('paid', reason, claim.id);

    res.status(200).json({ 
      message: 'Payout transaction sent successfully', 
      claimId,
      recipient: order.wallet,
      amount: payoutInBaseUnits.toString(),
      transactionHash: tx.hash 
    });

    // Optionally, wait for confirmation and log it
    tx.wait().then(receipt => {
      console.log(`  - Payout transaction CONFIRMED. Block: ${receipt.blockNumber}`);
    }).catch(err => {
      console.error(`  - Payout transaction FAILED after sending. Hash: ${tx.hash}`, err);
      // Here you might want to add logic to handle a failed transaction after it was sent
    });

  } catch (error) {
    console.error(`[ERROR] Payout for claim ${claimId} failed:`, error);
    error.statusCode = 500;
    return next(error);
  }
});

// 证据验证赔付接口（集成证据验证和上链）
app.post('/admin/payout/with-evidence', async (req, res, next) => {
  const { claimId, evidencePath } = req.body ?? {};
  res.locals.logContext.claimId = claimId;

  if (!claimId) {
    const error = new Error('Missing claimId');
    error.statusCode = 400;
    return next(error);
  }

  if (!payoutWallet || !liqpassContract) {
    const error = new Error('Payout system is not configured or initialized.');
    error.statusCode = 503; // Service Unavailable
    return next(error);
  }

  try {
    // 如果提供了证据路径，先导入证据
    if (evidencePath) {
      const claim = queries.getClaimById.get(claimId);
      if (!claim) {
        const error = new Error('Claim not found');
        error.statusCode = 404;
        return next(error);
      }
      
      console.log(`导入证据数据: ${evidencePath} 到订单 ${claim.orderId}`);
      await importEvidenceData(evidencePath, claim.orderId);
    }

    // 处理理赔（包含证据验证和上链）
    const result = await processClaimWithEvidence(claimId);
    
    const { claim, order, evidence, onchainRecord, validatedPayoutCents } = result;

    if (!order) {
      throw new Error('Original order not found for claim');
    }

    const fallbackPayoutCents = Number(order.payout ?? 0);
    const payoutAmountCents = Number.isFinite(validatedPayoutCents)
      ? validatedPayoutCents
      : fallbackPayoutCents;
    const payoutAmount = BigInt(Math.max(0, Math.round(payoutAmountCents)));
    
    // 转换为USDC基础单位
    const payoutInBaseUnits = payoutAmount * BigInt(10 ** 4); // (payout / 100) * (10 ** 6)

    console.log(`处理证据验证赔付: 理赔 ${claimId}`);
    console.log(`  - 订单: ${order.id}, 钱包: ${order.wallet}`);
    console.log(`  - 赔付金额: ${payoutAmount.toString()} 美分 (${payoutInBaseUnits.toString()} USDC单位)`);
    console.log(`  - 证据ID: ${evidence.id}, 上链交易: ${onchainRecord.txHash}`);

    // 发送交易
    const tx = await liqpassContract.payout(order.wallet, payoutInBaseUnits);
    console.log(`  - 赔付交易已发送. 哈希: ${tx.hash}`);

    // 更新数据库
    const reason = `证据验证赔付 - 证据: ${evidence.id}, 上链: ${onchainRecord.txHash}, 交易: ${tx.hash}`;
    queries.updateClaimStatus.run('paid', reason, claim.id);

    res.status(200).json({ 
      message: '证据验证赔付成功', 
      claimId,
      recipient: order.wallet,
      amount: payoutInBaseUnits.toString(),
      transactionHash: tx.hash,
      evidenceId: evidence.id,
      onchainTxHash: onchainRecord.txHash,
      validatedPayout: payoutAmount.toString()
    });

    // 等待交易确认
    tx.wait().then(receipt => {
      console.log(`  - 赔付交易已确认. 区块: ${receipt.blockNumber}`);
    }).catch(err => {
      console.error(`  - 赔付交易发送后失败. 哈希: ${tx.hash}`, err);
    });

  } catch (error) {
    console.error(`[ERROR] 证据验证赔付失败: ${claimId}`, error);
    error.statusCode = 500;
    return next(error);
  }
});

// --- 证据验证和赔付功能函数 ---

function validateEvidenceForClaim({ claim, order, evidence }) {
  const reasons = [];
  const computed = {
    skuId: order?.skuId ?? null,
    payoutAmount: null,
    payoutAmountCents: null,
    payoutCurrency: null,
    exchange: null,
    symbol: null,
    leverage: null,
    notional: null,
    liquidationTs: null,
  };

  if (!order) {
    reasons.push('订单不存在');
  }

  if (!evidence) {
    reasons.push('未找到关联的证据数据');
  }

  if (reasons.length > 0) {
    return { eligible: false, reasons, computed };
  }

  if (claim && evidence.orderId !== claim.orderId) {
    reasons.push('证据与理赔订单不匹配');
  }

  if (!VALID_EVIDENCE_STATUSES.has(evidence.status)) {
    reasons.push('证据状态无效');
  }

  if (claim?.evidenceHash) {
    const calculatedHash = crypto.createHash('sha256')
      .update(evidence.summaryJson + evidence.metaJson + evidence.merkleJson)
      .digest('hex');

    if (calculatedHash !== claim.evidenceHash) {
      reasons.push('证据哈希不匹配');
    }
  }

  const summary = safeParseJson(evidence.summaryJson, null);
  if (!summary) {
    reasons.push('summary.json 解析失败');
    return { eligible: false, reasons, computed };
  }

  const summaryFields = extractSummaryForValidation(summary);

  if (!summaryFields.isLiquidated) {
    reasons.push('证据显示未发生清算');
  }

  if (!Number.isFinite(summaryFields.payoutAmount) || summaryFields.payoutAmount <= 0) {
    reasons.push('证据中未找到有效的赔付金额');
  } else {
    computed.payoutAmount = summaryFields.payoutAmount;
    computed.payoutAmountCents = Math.round(summaryFields.payoutAmount * 100);
  }

  computed.payoutCurrency = summaryFields.payoutCurrency ?? 'USDC';
  computed.exchange = summaryFields.exchange ?? null;
  computed.symbol = summaryFields.symbol ?? null;
  computed.leverage = summaryFields.leverage ?? null;
  computed.notional = summaryFields.notional ?? null;
  computed.liquidationTs = summaryFields.liquidationTs ?? null;

  if (computed.payoutCurrency && computed.payoutCurrency.toUpperCase() !== 'USDC') {
    reasons.push('赔付币种不是 USDC');
  }

  if (computed.notional !== null && computed.notional <= 0) {
    reasons.push('证据中缺少有效的名义价值');
  }

  if (summaryFields.window && computed.liquidationTs) {
    const { beginMs, endMs } = summaryFields.window;
    if (Number.isFinite(beginMs) && computed.liquidationTs < beginMs) {
      reasons.push('清算时间早于证据窗口');
    }
    if (Number.isFinite(endMs) && computed.liquidationTs > endMs) {
      reasons.push('清算时间晚于证据窗口');
    }
  }

  if (order?.exchange && summaryFields.exchange) {
    const orderExchange = normalizeExchangeName(order.exchange);
    const summaryExchange = normalizeExchangeName(summaryFields.exchange);
    if (orderExchange && summaryExchange && orderExchange !== summaryExchange) {
      reasons.push('证据中的交易所与订单不一致');
    }
  }

  if (order?.pair && summaryFields.symbol) {
    const orderPair = normalizePairSymbol(order.pair);
    const summaryPair = normalizePairSymbol(summaryFields.symbol);
    if (orderPair && summaryPair && orderPair !== summaryPair) {
      reasons.push('证据中的交易对与订单不一致');
    }
  }

  if (computed.payoutAmountCents !== null) {
    const skuRules = getSkuValidationRule(order?.skuId);
    if (skuRules.minPayoutCents && computed.payoutAmountCents < skuRules.minPayoutCents) {
      reasons.push(`赔付金额低于 SKU (${order?.skuId}) 最低值`);
    }
    if (skuRules.maxPayoutCents && computed.payoutAmountCents > skuRules.maxPayoutCents) {
      reasons.push(`赔付金额超过 SKU (${order?.skuId}) 上限`);
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    computed,
  };
}

async function processClaimWithEvidence(claimId) {
  const claim = queries.getClaimById.get(claimId);
  if (!claim) {
    throw new Error('理赔不存在');
  }
  
  if (claim.status !== 'approved') {
    throw new Error(`理赔状态为'${claim.status}'，无法处理赔付`);
  }
  
  const order = queries.getOrderById.get(claim.orderId);
  if (!order) {
    throw new Error('订单不存在，无法验证理赔');
  }

  // 获取关联的最新证据
  const evidence = getLatestEvidenceForOrder(claim.orderId);
  
  // 验证证据
  const validation = validateEvidenceForClaim({ claim, order, evidence });
  if (!validation.eligible) {
    throw new Error('证据验证失败: ' + (validation.reasons.join('; ') || '未知原因'));
  }
  
  // 如果证据未上链，先上链
  const onchainRecord = getEvidenceOnchainByEvidenceId(evidence.id);
  if (!onchainRecord || onchainRecord.status !== 'confirmed') {
    console.log(`证据 ${evidence.id} 未上链或未确认，开始上链过程...`);
    await submitEvidenceToChain(evidence);
    
    // 等待上链确认
    await new Promise(resolve => setTimeout(resolve, 6000));
    
    const updatedOnchain = getEvidenceOnchainByEvidenceId(evidence.id);
    if (!updatedOnchain || updatedOnchain.status !== 'confirmed') {
      throw new Error('证据上链确认超时');
    }
  }
  
  return {
    claim,
    order,
    evidence,
    onchainRecord: onchainRecord || getEvidenceOnchainByEvidenceId(evidence.id),
    validationResult: validation,
    validatedPayoutCents: validation.computed.payoutAmountCents ?? null,
  };
}

// --- 证据导入和上链功能函数 ---

async function importEvidenceData(evidencePath, orderId) {
  const normalizedPath = path.resolve(evidencePath);
  const existing = getEvidenceByPathAndOrder(orderId, normalizedPath);
  if (existing) {
    console.log(`证据已存在: ${existing.id}, 路径: ${normalizedPath}`);
    return { id: existing.id, alreadyImported: true, record: existing };
  }

  const evidenceId = crypto.randomUUID();
  const evidenceType = path.basename(normalizedPath).startsWith('binance') ? 'binance' : 'okx';
  
  // 读取证据文件
  const evidenceFiles = {};
  const fileNames = ['meta.json', 'summary.json', 'merkle.json', 'order.json', 'fills.json', 
                     'instrument.json', 'bills.json', 'verification_result.json', 
                     'account_info.json', 'liquidation_orders.json', 'position.json', 'trades.json'];
  
  for (const fileName of fileNames) {
    const filePath = path.join(normalizedPath, fileName);
    if (fs.existsSync(filePath)) {
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        evidenceFiles[fileName.replace('.json', 'Json')] = content;
      } catch (error) {
        console.warn(`读取证据文件失败: ${filePath}`, error.message);
      }
    }
  }
  
  const merkleRoot = deriveMerkleRoot(evidenceFiles);
  
  // 创建证据记录
  const evidenceRecord = {
    id: evidenceId,
    orderId,
    evidenceType,
    evidencePath: normalizedPath,
    metaJson: evidenceFiles.metaJson || '{}',
    summaryJson: evidenceFiles.summaryJson || '{}',
    merkleRoot,
    merkleJson: evidenceFiles.merkleJson || '{}',
    orderJson: evidenceFiles.orderJson || '{}',
    fillsJson: evidenceFiles.fillsJson || '[]',
    instrumentJson: evidenceFiles.instrumentJson || '{}',
    billsJson: evidenceFiles.billsJson || '[]',
    verificationResultJson: evidenceFiles.verification_resultJson || '{}',
    accountInfoJson: evidenceFiles.account_infoJson || '{}',
    liquidationOrdersJson: evidenceFiles.liquidation_ordersJson || '[]',
    positionJson: evidenceFiles.positionJson || '{}',
    tradesJson: evidenceFiles.tradesJson || '[]',
    status: 'imported',
    importedAt: new Date().toISOString()
  };
  
  insertEvidenceRecord(evidenceRecord);
  console.log(`证据导入成功: ${evidenceId}, 订单: ${orderId}, 类型: ${evidenceType}`);
  
  return { id: evidenceId, alreadyImported: false, record: evidenceRecord };
}

async function submitEvidenceToChain(evidence) {
  if (!SIMULATED_ONCHAIN_ENABLED) {
    throw new Error('当前环境未启用模拟上链 (SIMULATED_ONCHAIN=false)');
  }

  const onchainId = crypto.randomUUID();
  
  // 计算证据哈希
  const evidenceHash = crypto.createHash('sha256')
    .update(evidence.summaryJson + evidence.metaJson + evidence.merkleJson)
    .digest('hex');
  
  // 模拟上链过程（实际项目中需要连接区块链）
  const txHash = '0x' + crypto.randomBytes(32).toString('hex');
  
  const onchainRecord = {
    id: onchainId,
    evidenceId: evidence.id,
    txHash,
    chainId: '8453', // Base chain
    contractAddress: process.env.CONTRACT_ADDRESS || '0x9552b58d323993f84d01e3744f175f47a9462f94',
    merkleRoot: evidence.merkleRoot || '0x0',
    evidenceHash,
    status: 'submitted',
    createdAt: new Date().toISOString(),
    confirmedAt: null
  };
  
  insertEvidenceOnchainRecord(onchainRecord);
  updateEvidenceStatus(evidence.id, 'onchain_pending');
  console.log(`证据上链成功: ${evidence.id}, 交易哈希: ${txHash}`);
  
  // 模拟交易确认（实际项目中需要监听区块链事件）
  setTimeout(() => {
    updateEvidenceOnchainStatus(onchainId, 'confirmed', new Date().toISOString());
    updateEvidenceStatus(evidence.id, 'onchain_confirmed');
    console.log(`证据上链确认: ${evidence.id}`);
  }, 5000);
  
  return onchainRecord;
}

async function ensureEvidenceOnchain(evidence) {
  if (!evidence) {
    throw new Error('证据不存在，无法上链');
  }

  const existingOnchain = getEvidenceOnchainByEvidenceId(evidence.id);
  if (existingOnchain) {
    return existingOnchain;
  }

  return submitEvidenceToChain(evidence);
}

// --- Error Handling ---

app.use((error, req, res, next) => {
  const status = error.statusCode ?? 500;
  res.locals.logContext = {
    ...res.locals.logContext,
    msg: error.message ?? 'internal error',
  };
  res.status(status).json({
    message: error.message ?? 'Internal Server Error',
    details: error.details ?? undefined,
  });
});

// --- Server Start ---

app.listen(PORT, () => {
  console.log(`[us-backend] listening on http://localhost:${PORT}`);
  console.log(`[us-backend] payout mode=${PAYOUT_MODE}, default payout address=${DEFAULT_PAYOUT_ADDRESS}`);
});
