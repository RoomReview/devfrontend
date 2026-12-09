import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Button from '@/components/common/Button';
import { paymentService, type CheckoutConfirmation } from '@/services/payment.service';
import { scoreReportService } from '@/services/score-report.service';

const CheckoutSuccessPage = () => {
  const [searchParams] = useSearchParams();
  const [confirmation, setConfirmation] = useState<CheckoutConfirmation | null>(null);
  const [error, setError] = useState(false);
  const [reportReady, setReportReady] = useState(false);

  useEffect(() => {
    const sessionId = searchParams.get('session_id');
    if (!sessionId) {
      setError(true);
      return;
    }
    let active = true;
    let retry: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const check = async () => {
      try {
        const result = await paymentService.confirmCheckout(sessionId);
        if (!active) return;
        setConfirmation(result);
        if (result.status === 'PAID') {
          if (!result.scoreReportId) return;
          const report = await scoreReportService.get(result.scoreReportId);
          if (!active) return;
          if (report.status === 'READY') {
            setReportReady(true);
            return;
          }
          if (report.status === 'FAILED') return;
        }
        if (result.status !== 'FAILED' && result.status !== 'CANCELLED' && ++attempts <= 15) {
          retry = setTimeout(() => void check(), 2000);
        }
      } catch {
        if (active) setError(true);
      }
    };
    void check();
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [searchParams]);

  const failed = error || confirmation?.status === 'FAILED' || confirmation?.status === 'CANCELLED';
  const paid = confirmation?.status === 'PAID';
  const isSubscription = confirmation?.mode === 'subscription';
  const title = failed ? 'We could not confirm this payment' : paid ? 'Payment received' : 'Payment is being confirmed';
  let message = 'We are waiting for Stripe to confirm your payment. You can check the status from your account.';
  if (failed) {
    message = 'Please open your account to check the status, or contact support if you were charged.';
  } else if (paid) {
    message = isSubscription
      ? 'Your subscription is active. Open your account to see your report allowance.'
      : reportReady
        ? 'Your report is ready to open from your account.'
        : 'Your report is being prepared. You can download it from your account when it is ready.';
  }

  return (
    <main className="min-h-screen bg-[#F8F4F1] px-4 py-20">
      <div className="mx-auto max-w-xl rounded-[30px] border border-[#E5DCD5] bg-white p-10 text-center">
        <h1 className="text-3xl font-bold text-[#1A2B3C]">{title}</h1>
        <p className="mt-4 text-[#4B5563]">{message}</p>
        <Link to="/account" className="mt-8 inline-flex"><Button>{isSubscription ? 'Open account' : 'Open order history'}</Button></Link>
      </div>
    </main>
  );
};

export default CheckoutSuccessPage;
