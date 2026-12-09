import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Button from '@/components/common/Button';
import { paymentService, type CheckoutConfirmation } from '@/services/payment.service';
import { scoreReportService } from '@/services/score-report.service';

const CheckoutSuccessPage = () => {
  const [searchParams] = useSearchParams();
  const [confirmation, setConfirmation] = useState<CheckoutConfirmation | null>(null);
  const [error, setError] = useState(false);
  const [reportStatus, setReportStatus] = useState<'READY' | 'FAILED' | null>(null);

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
          if (report.status === 'READY' || report.status === 'FAILED') {
            setReportStatus(report.status);
            return;
          }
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

  const failed = confirmation?.status === 'FAILED' || confirmation?.status === 'CANCELLED' || (error && !confirmation);
  const paid = confirmation?.status === 'PAID';
  const isSubscription = confirmation?.mode === 'subscription';
  const title = failed ? 'We could not confirm this payment' : paid ? 'Payment received' : 'Payment is being confirmed';
  let message = 'We are waiting for Stripe to confirm your payment. You can check the status from your account.';
  if (paid && error) {
    message = 'Payment was confirmed, but we could not check report status. Open My reports to check it.';
  } else if (failed) {
    message = 'Please open your account to check the status, or contact support if you were charged.';
  } else if (paid) {
    message = isSubscription
      ? 'Your subscription is active. Open your account to see your report allowance.'
      : reportStatus === 'READY'
        ? 'Your report is ready to download from My reports.'
        : reportStatus === 'FAILED'
          ? 'The report could not be generated. You can retry from My reports at no additional charge.'
          : 'Your report is being prepared. You can download it from My reports when it is ready.';
  }

  return (
    <main className="min-h-screen bg-[#F8F4F1] px-4 py-20">
      <div className="mx-auto max-w-xl rounded-[30px] border border-[#E5DCD5] bg-white p-10 text-center">
        <h1 className="text-3xl font-bold text-[#1A2B3C]">{title}</h1>
        <p className="mt-4 text-[#4B5563]">{message}</p>
        <Link to={isSubscription ? "/account" : "/account#my-reports"} className="mt-8 inline-flex"><Button>{isSubscription ? 'Open account' : 'Open My reports'}</Button></Link>
      </div>
    </main>
  );
};

export default CheckoutSuccessPage;
