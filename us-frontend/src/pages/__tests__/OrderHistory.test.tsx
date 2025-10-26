import React from 'react';
import { render, screen } from '@testing-library/react';
import { OrderHistoryPage } from '../OrderHistory';

jest.mock('../../services/order', () => ({
  fetchOrderHistory: jest.fn().mockResolvedValue({
    meta: { wallet: '0x0', page: 1, pageSize: 10, total: 0, hasNext: false },
    items: [],
  }),
}));

jest.mock('react-router-dom', () => ({
  useNavigate: () => jest.fn(),
}));

const mockUseWallet = jest.fn();

jest.mock('../../contexts/WalletContext', () => ({
  ...jest.requireActual('../../contexts/WalletContext'),
  useWallet: () => mockUseWallet(),
}));

describe('OrderHistoryPage', () => {
  beforeEach(() => {
    mockUseWallet.mockReturnValue({
      account: '0x123',
      isConnected: true,
      connectWallet: jest.fn(),
      disconnectWallet: jest.fn(),
    });
  });

  it('renders heading and filters when wallet connected', async () => {
    render(<OrderHistoryPage />);
    expect(await screen.findByText('订单管理')).toBeInTheDocument();
    expect(await screen.findByText('订单状态')).toBeInTheDocument();
  });

  it('shows wallet reminder when not connected', async () => {
    mockUseWallet.mockReturnValue({
      account: null,
      isConnected: false,
      connectWallet: jest.fn(),
      disconnectWallet: jest.fn(),
    });
    render(<OrderHistoryPage />);
    expect(await screen.findByText('请先连接钱包以加载订单。')).toBeInTheDocument();
  });
});
