import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import type { EthereumProvider } from '../types/wallet';

const BASE_CHAIN_ID = '0x2105';
const BASE_CHAIN_PARAMS = {
  chainId: BASE_CHAIN_ID,
  chainName: 'Base Mainnet',
  nativeCurrency: {
    name: 'Ether',
    symbol: 'ETH',
    decimals: 18,
  },
  rpcUrls: ['https://mainnet.base.org'],
  blockExplorerUrls: ['https://basescan.org'],
};

const isBrowser = typeof window !== 'undefined';
const getEthereum = (): EthereumProvider | undefined => (isBrowser ? (window.ethereum as EthereumProvider | undefined) : undefined);
const normalizeAccounts = (accounts: unknown): string[] => (Array.isArray(accounts) ? accounts.filter((item): item is string => typeof item === 'string') : []);

interface WalletContextType {
  isConnected: boolean;
  account: string | null;
  address: string | null;
  wallet: string | null;
  chainId: string | null;
  isConnecting: boolean;
  error: string | null;
  ethereumProvider: EthereumProvider | null;
  connectWallet: () => Promise<void>;
  disconnectWallet: () => void;
  switchToBaseNetwork: () => Promise<void>;
}

const WalletContext = createContext<WalletContextType | undefined>(undefined);

export const useWallet = () => {
  const context = useContext(WalletContext);
  if (!context) {
    throw new Error('useWallet must be used within a WalletProvider');
  }
  return context;
};

interface WalletProviderProps {
  children: ReactNode;
}

export const WalletProvider: React.FC<WalletProviderProps> = ({ children }) => {
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ethereumProvider, setEthereumProvider] = useState<EthereumProvider | null>(null);

  const updateAccountState = useCallback((accounts: string[]) => {
    if (!accounts.length) {
      setAccount(null);
      setIsConnected(false);
      return;
    }
    setAccount(accounts[0]);
    setIsConnected(true);
  }, []);

  const ensureBaseNetwork = useCallback(async (providerInput?: EthereumProvider | null) => {
    const provider = providerInput ?? getEthereum();
    if (!provider) {
      throw new Error('未检测到浏览器钱包');
    }

    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: BASE_CHAIN_ID }],
      });
      setChainId(BASE_CHAIN_ID);
    } catch (error: any) {
      if (error?.code === 4902) {
        await provider.request({ method: 'wallet_addEthereumChain', params: [BASE_CHAIN_PARAMS] });
        setChainId(BASE_CHAIN_ID);
      } else {
        throw error;
      }
    }
  }, []);

  const connectWallet = useCallback(async () => {
    const provider = getEthereum();
    if (!provider) {
      setError('请安装 MetaMask 或兼容钱包');
      return;
    }

    setIsConnecting(true);
    setError(null);

    try {
      setEthereumProvider(provider);
      const accounts = normalizeAccounts(await provider.request<string[]>({ method: 'eth_requestAccounts' }));
      if (!accounts.length) {
        throw new Error('未授权任何账户');
      }
      updateAccountState(accounts);

      const currentChainId = await provider.request<string>({ method: 'eth_chainId' }).catch(() => null);
      if (currentChainId) {
        setChainId(currentChainId);
      }

      await ensureBaseNetwork(provider);
    } catch (err: any) {
      console.error('钱包连接失败:', err);
      if (err?.code === 4001) {
        setError('用户拒绝了连接请求');
      } else {
        setError(err?.message ?? '钱包连接失败，请重试');
      }
    } finally {
      setIsConnecting(false);
    }
  }, [ensureBaseNetwork, updateAccountState]);

  const disconnectWallet = useCallback(() => {
    setAccount(null);
    setIsConnected(false);
    setError(null);
  }, []);

  const switchToBaseNetwork = useCallback(async () => {
    try {
      await ensureBaseNetwork(ethereumProvider);
    } catch (err) {
      console.error('切换 Base 网络失败:', err);
      setError((err as Error).message ?? '切换网络失败');
    }
  }, [ensureBaseNetwork, ethereumProvider]);

  useEffect(() => {
    const provider = getEthereum();
    if (!provider) return;
    setEthereumProvider(provider);

    let mounted = true;

    const bootstrap = async () => {
      try {
        const accounts = normalizeAccounts(await provider.request<string[]>({ method: 'eth_accounts' }));
        if (mounted) {
          updateAccountState(accounts);
        }
      } catch (err) {
        console.error('读取账户失败:', err);
      }

      try {
        const currentChainId = await provider.request<string>({ method: 'eth_chainId' });
        if (mounted) {
          setChainId(currentChainId);
        }
      } catch (err) {
        console.error('读取链 ID 失败:', err);
      }
    };

    bootstrap();

    const handleAccountsChanged = (nextAccounts: string[]) => {
      updateAccountState(nextAccounts ?? []);
    };

    const handleChainChanged = (nextChainId: string) => {
      setChainId(nextChainId);
    };

    provider.on?.('accountsChanged', handleAccountsChanged);
    provider.on?.('chainChanged', handleChainChanged);

    return () => {
      mounted = false;
      provider.removeListener?.('accountsChanged', handleAccountsChanged);
      provider.removeListener?.('chainChanged', handleChainChanged);
    };
  }, [updateAccountState]);

  const value: WalletContextType = {
    isConnected,
    account,
    address: account,
    wallet: account,
    chainId,
    isConnecting,
    error,
    ethereumProvider,
    connectWallet,
    disconnectWallet,
    switchToBaseNetwork,
  };

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
};
