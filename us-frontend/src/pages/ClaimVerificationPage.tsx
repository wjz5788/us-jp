import React, { useState, useEffect } from 'react';
import { getPendingClaims, verifyClaimTrades, approveClaim, rejectClaim, PendingClaim, VerificationResult } from '../services/admin';

export function ClaimVerificationPage() {
  const [pendingClaims, setPendingClaims] = useState<PendingClaim[]>([]);
  const [selectedClaim, setSelectedClaim] = useState<PendingClaim | null>(null);
  const [verificationResult, setVerificationResult] = useState<VerificationResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchPendingClaims();
  }, []);

  const fetchPendingClaims = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const claims = await getPendingClaims();
      setPendingClaims(claims);
    } catch (e: any) {
      setError(e.message);
    }
    setIsLoading(false);
  };

  const handleSelectClaim = (claim: PendingClaim) => {
    setSelectedClaim(claim);
    setVerificationResult(null); // Reset verification result when a new claim is selected
  };

  const handleVerify = async () => {
    if (!selectedClaim) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await verifyClaimTrades(selectedClaim.id);
      setVerificationResult(result);
    } catch (e: any) {
      setError(e.message);
    }
    setIsLoading(false);
  };

  const handleApprove = async () => {
    if (!selectedClaim) return;
    setIsLoading(true);
    try {
      await approveClaim(selectedClaim.id);
      // Refresh list after approval
      fetchPendingClaims();
      setSelectedClaim(null);
      setVerificationResult(null);
    } catch (e: any) {
      setError(e.message);
    }
    setIsLoading(false);
  };

  const handleReject = async () => {
    if (!selectedClaim) return;
    const reason = prompt('Please provide a reason for rejection:', 'Manually rejected by admin');
    if (!reason) return; // User cancelled
    setIsLoading(true);
    try {
      await rejectClaim(selectedClaim.id, reason);
      // Refresh list after rejection
      fetchPendingClaims();
      setSelectedClaim(null);
      setVerificationResult(null);
    } catch (e: any) {
      setError(e.message);
    }
    setIsLoading(false);
  };

  return (
    <div className="flex h-[calc(100vh-200px)] bg-slate-900 text-white">
      {/* Left Sidebar: Pending Claims List */}
      <div className="w-1/3 border-r border-slate-700 overflow-y-auto">
        <div className="p-4 border-b border-slate-700">
          <h2 className="text-xl font-bold">Pending Claims ({pendingClaims.length})</h2>
        </div>
        {isLoading && pendingClaims.length === 0 ? (
          <p className="p-4 text-slate-400">Loading claims...</p>
        ) : (
          <ul>
            {pendingClaims.map(claim => (
              <li key={claim.id} 
                  onClick={() => handleSelectClaim(claim)}
                  className={`p-4 border-b border-slate-800 cursor-pointer hover:bg-slate-800 ${
                    selectedClaim?.id === claim.id ? 'bg-slate-700' : ''
                  }`}>
                <p className="font-mono text-sm">{claim.id}</p>
                <p className="text-xs text-slate-400">Order: {claim.orderId}</p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Right Panel: Claim Details */}
      <div className="w-2/3 overflow-y-auto p-6">
        {selectedClaim ? (
          <div>
            <h2 className="text-2xl font-bold mb-4">Claim Details</h2>
            <div className="bg-slate-800 p-4 rounded-lg mb-6">
              <p><strong className="text-slate-400">Claim ID:</strong> {selectedClaim.id}</p>
              <p><strong className="text-slate-400">Order ID:</strong> {selectedClaim.orderId}</p>
              <p><strong className="text-slate-400">Wallet:</strong> {selectedClaim.wallet}</p>
              <p><strong className="text-slate-400">Status:</strong> <span className="font-mono bg-yellow-900/50 text-yellow-300 px-2 py-1 rounded">{selectedClaim.status}</span></p>
              <p><strong className="text-slate-400">Evidence Hash:</strong> {selectedClaim.evidenceHash}</p>
            </div>

            <button onClick={handleVerify} disabled={isLoading || !!verificationResult} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded disabled:opacity-50">
              {isLoading ? 'Verifying...' : 'Fetch Trade History for Verification'}
            </button>

            {error && <p className="text-red-400 mt-4">Error: {error}</p>}

            {verificationResult && (
              <div className="mt-6">
                <h3 className="text-xl font-bold mb-2">Verification Result</h3>
                <div className="bg-slate-800 p-4 rounded-lg">
                  <h4 className="font-bold mb-2">Fetched Trades ({verificationResult.trades.length})</h4>
                  {verificationResult.trades.length > 0 ? (
                    <pre className="text-xs bg-slate-900 p-2 rounded overflow-x-auto">
                      {JSON.stringify(verificationResult.trades, null, 2)}
                    </pre>
                  ) : (
                    <p className="text-slate-400">No trades found for this order since it was created.</p>
                  )}
                </div>
                <div className="mt-4 flex space-x-4">
                  <button onClick={handleApprove} disabled={isLoading} className="flex-1 bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded disabled:opacity-50">
                    Approve Claim
                  </button>
                  <button onClick={handleReject} disabled={isLoading} className="flex-1 bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded disabled:opacity-50">
                    Reject Claim
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-center h-full">
            <p className="text-slate-500">Select a claim from the list to view details.</p>
          </div>
        )}
      </div>
    </div>
  );
}
