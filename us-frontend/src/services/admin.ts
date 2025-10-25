import { API_BASE_URL } from '../config';

// Assuming a common API client, or using fetch directly
async function adminApiRequest(path: string, options: RequestInit = {}) {
  const url = `${API_BASE_URL}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({ message: 'An unknown error occurred' }));
    throw new Error(errorBody.message);
  }
  return response.json();
}

export interface PendingClaim {
  id: string;
  orderId: string;
  wallet: string;
  evidenceHash: string;
  status: string;
  createdAt: string;
}

export interface VerificationResult {
  claim: any;
  order: any;
  trades: any[];
}

/**
 * Fetches all claims with 'received' status.
 */
export function getPendingClaims(): Promise<PendingClaim[]> {
  return adminApiRequest('/admin/claims/pending');
}

/**
 * Triggers the verification process for a single claim.
 * @param claimId The ID of the claim to verify.
 */
export function verifyClaimTrades(claimId: string): Promise<VerificationResult> {
  return adminApiRequest(`/admin/claims/${claimId}/verify`, { method: 'POST' });
}

/**
 * Approves a claim.
 * @param claimId The ID of the claim to approve.
 */
export function approveClaim(claimId: string, reason: string = 'Manually approved by admin'): Promise<{ message: string }> {
  return adminApiRequest(`/admin/claims/${claimId}/approve`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

/**
 * Rejects a claim.
 * @param claimId The ID of the claim to reject.
 */
export function rejectClaim(claimId: string, reason: string = 'Manually rejected by admin'): Promise<{ message: string }> {
  return adminApiRequest(`/admin/claims/${claimId}/reject`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}
