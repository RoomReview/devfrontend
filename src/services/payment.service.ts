import apiClient from '@/lib/apiClient';

export interface ReportOrder {
  orderId: string;
  scoreReportId: string;
  amount: number;
  currency: string;
  status: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
  paidAt: string | null;
  createdAt: string;
  reportStatus?: 'WAITING' | 'GENERATING' | 'READY' | 'FAILED';
}

export interface BillingStatus {
  trial: { trialStartedAt: string | null; trialEndsAt: string | null };
  trialActive: boolean;
  canManageTeam: boolean;
  creditsBalance: number;
  monthlyReportAllowance: number;
  cycleReportsRemaining: number | null;
  cycleEndsAt: string | null;
  earlyAccessDiscountEligible: boolean;
  subscription: {
    status: 'INCOMPLETE' | 'ACTIVE' | 'PAST_DUE' | 'CANCELED' | 'UNPAID';
    planId?: string | null;
    seatLimit: number;
    cycleAllowance: boolean;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  } | null;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  users: number;
  monthlyReports: number;
  amount: number;
}

export interface CheckoutConfirmation {
  sessionId: string;
  mode?: 'payment' | 'subscription';
  status: ReportOrder['status'];
  paymentStatus: string | null;
  orderId: string | null;
  scoreReportId: string | null;
}

interface CheckoutResponse {
  order: ReportOrder;
  checkoutUrl: string | null;
}

const REPORT_TRIAL_CREDITS_KEY = 'roomreview-report-trial-credits';

export const getStoredGuestReportCredits = (): number => {
  if (typeof window === 'undefined') return 0;
  const rawValue = window.localStorage.getItem(REPORT_TRIAL_CREDITS_KEY);
  if (rawValue == null) return 0;

  const value = Number(rawValue);
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
};

export const consumeGuestReportCredit = (): number => {
  if (typeof window === 'undefined') return 0;
  const nextBalance = Math.max(0, getStoredGuestReportCredits() - 1);
  window.localStorage.setItem(REPORT_TRIAL_CREDITS_KEY, String(nextBalance));
  return nextBalance;
};

export const ensureReportCreditsAvailable = async (isAuthenticated: boolean): Promise<{ allowed: boolean; remainingCredits: number; source: 'user' | 'guest' | 'none' }> => {
  if (!isAuthenticated) {
    const remainingCredits = getStoredGuestReportCredits();
    return {
      allowed: remainingCredits > 0,
      remainingCredits,
      source: remainingCredits > 0 ? 'guest' : 'none',
    };
  }

  const billing = await paymentService.getBilling();
  const remainingCredits = Number(billing?.creditsBalance ?? 0);
  return {
    allowed: remainingCredits > 0,
    remainingCredits,
    source: remainingCredits > 0 ? 'user' : 'none',
  };
};

export const paymentService = {
  getSubscriptionPlans: async (): Promise<SubscriptionPlan[]> => {
    const response = await apiClient.get<{ data: SubscriptionPlan[] }>('/payments/subscription/plans');
    return response.data.data;
  },
  createCheckout: async (reportId: string): Promise<CheckoutResponse> => {
    const response = await apiClient.post<{ data: CheckoutResponse }>(`/payments/reports/${reportId}/checkout`);
    return response.data.data;
  },

  getOrderHistory: async (): Promise<ReportOrder[]> => {
    const response = await apiClient.get<{ data: ReportOrder[] }>('/payments/orders');
    return response.data.data;
  },

  confirmCheckout: async (sessionId: string): Promise<CheckoutConfirmation> => {
    const response = await apiClient.get<{ data: CheckoutConfirmation }>(`/payments/checkout/${encodeURIComponent(sessionId)}`);
    return response.data.data;
  },

  getBilling: async (): Promise<BillingStatus> => {
    const response = await apiClient.get<{ data: BillingStatus }>('/payments/billing');
    return response.data.data;
  },

  validateSubscriptionPromoCode: async (promoCode: string): Promise<void> => {
    await apiClient.post('/payments/subscription/promo-code', { promoCode });
  },

  createSubscriptionCheckout: async (planId?: string, promoCode?: string): Promise<string | null> => {
    const response = await apiClient.post<{ data: { checkoutUrl: string | null } }>(
      '/payments/subscription/checkout',
      { planId, promoCode },
    );
    return response.data.data.checkoutUrl;
  },

  downloadReport: async (reportId: string): Promise<void> => {
    const response = await apiClient.get<Blob>(`/score-reports/${reportId}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `roomreview-report-${reportId}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  ensureReportCreditsAvailable,
  consumeGuestReportCredit,
  getStoredGuestReportCredits,
};
