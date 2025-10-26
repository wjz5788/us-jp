import { API_BASE_URL } from '../config';
import type { Sku } from './catalog';

export interface OrderPayload {
  skuId: string;
  exchange: string;
  pair: string; // e.g., 'BTCUSDT'
  orderRef: string; // A client-generated reference
  wallet: string; // The user's wallet address
  premium: number;
  payout: number;
  paymentMethod: 'wallet' | 'card' | 'usdc'; // Payment method
  transactionHash?: string; // USDC transaction hash
  paymentMethodUsed?: 'permit2' | 'usdc'; // Specific payment method used
  testPremiumUSDC?: number;
  testPayoutUSDC?: number;
}

export interface OrderResponse {
  orderId: string;
  status: string;
  createdAt: string;
}

export interface OrderHistoryItem {
  id: string;
  wallet: string;
  skuId: string;
  exchange: string;
  pair: string;
  orderRef: string;
  premium: number;
  payout: number;
  status: string;
  createdAt: string;
  latestPayment?: PaymentSummary | null;
}

export interface PaymentSummary {
  txHash: string;
  status: string;
  chainId: number;
  tokenAddress: string;
  amountUSDC: number;
  blockNumber: number | null;
  confirmedAt: string | null;
  createdAt: string | null;
}

export interface OrderHistoryMeta {
  wallet: string;
  page: number;
  pageSize: number;
  total: number;
  hasNext: boolean;
  status?: string[];
  search?: string;
  from?: string;
  to?: string;
}

export interface OrderHistoryResponse {
  meta: OrderHistoryMeta;
  items: OrderHistoryItem[];
}

export interface OrderHistoryQuery {
  wallet: string;
  status?: string[];
  search?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export async function createOrder(payload: OrderPayload): Promise<OrderResponse> {
  const idempotencyKey = crypto.randomUUID();

  try {
    const response = await fetch(`${API_BASE_URL}/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({})) // Gracefully handle non-json error bodies
      console.error('Failed to create order:', errorBody);
      
      // Provide more user-friendly error messages
  let errorMessage = 'Failed to create order';
  if (response.status === 400) {
    errorMessage = 'Order information is incomplete, please check your input';
  } else if (response.status === 409) {
    errorMessage = 'Order already exists, please do not submit duplicate orders';
  } else if (response.status >= 500) {
    errorMessage = 'Server error, please try again later';
  }
      
      throw new Error(errorMessage);
    }

    const data = await response.json();
    return data as OrderResponse;
  } catch (error) {
    // Provide more user-friendly error messages
    let errorMessage = 'Failed to create order';
    if (error instanceof TypeError) {
      if (error.message.includes('Failed to fetch')) {
        errorMessage = 'Unable to connect to backend service, please check your network connection';
      } else {
        errorMessage = 'Failed to create order, please try again later';
      }
    } else if (error.message) {
      // Provide more specific error messages based on error information
      if (error.message.includes('Invalid order data')) {
        errorMessage = 'Order information is incomplete, please check your input';
      } else if (error.message.includes('Order already exists')) {
        errorMessage = 'Order already exists, please do not submit duplicate orders';
      } else if (error.message.includes('Server error')) {
        errorMessage = 'Server error, please try again later';
      } else {
        errorMessage = error.message;
      }
    }
    
    throw new Error(errorMessage);
  }
}

export async function fetchOrderHistory(params: string | OrderHistoryQuery): Promise<OrderHistoryResponse> {
  const query: OrderHistoryQuery =
    typeof params === 'string'
      ? { wallet: params }
      : params;

  if (!query.wallet) {
    throw new Error('Wallet address is required');
  }

  const searchParams = new URLSearchParams();
  searchParams.set('wallet', query.wallet);

  if (query.status && query.status.length > 0) {
    searchParams.set('status', query.status.join(','));
  }

  if (query.search && query.search.trim()) {
    searchParams.set('search', query.search.trim());
  }

  if (query.from) {
    searchParams.set('from', query.from);
  }

  if (query.to) {
    searchParams.set('to', query.to);
  }

  if (query.page) {
    searchParams.set('page', query.page.toString());
  }

  if (query.pageSize) {
    searchParams.set('pageSize', query.pageSize.toString());
  }

  try {
    const response = await fetch(`${API_BASE_URL}/orders/history?${searchParams.toString()}`);

    if (!response.ok) {
      throw new Error('Failed to fetch order history');
    }

    const data = await response.json();
    return data as OrderHistoryResponse;
  } catch (error) {
    console.error('Error fetching order history:', error);
    throw new Error('Failed to load order history');
  }
}

export interface DirectOrderRequest {
  skuId: string;
  amountUSDC: number | string;
  wallet: string;
  memo?: string;
}

export interface DirectOrderResponse {
  orderId: string;
  status: string;
  skuId: string;
  wallet: string;
  amountUSDC: number;
  decimals: number;
  chainId: number;
  usdcToken: string;
  merchantAddress: string;
  instructions: {
    switchChain: string;
    token: string;
    recipient: string;
    amount: number;
  };
  createdAt: string;
}

export interface DirectOrderConfirmRequest {
  orderId: string;
  txHash: string;
  wallet?: string;
}

export interface DirectOrderConfirmResponse {
  orderId: string;
  status: string;
  txHash: string;
  amountUSDC: number;
  wallet: string;
  merchantAddress: string;
  chainId: number;
  tokenAddress: string;
  blockNumber: number | null;
  confirmedAt: string;
}

export async function createDirectOrder(payload: DirectOrderRequest): Promise<DirectOrderResponse> {
  const response = await fetch(`${API_BASE_URL}/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const message = await response.text().catch(() => '');
    throw new Error(message || 'Failed to create direct order');
  }

  return (await response.json()) as DirectOrderResponse;
}

export async function confirmDirectOrder(
  payload: DirectOrderConfirmRequest
): Promise<DirectOrderConfirmResponse> {
  const response = await fetch(`${API_BASE_URL}/orders/confirm`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const message = await response.text().catch(() => '');
    throw new Error(message || 'Failed to confirm payment');
  }

  return (await response.json()) as DirectOrderConfirmResponse;
}
