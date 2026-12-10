import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Check, Star, UserRound, UsersRound } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/common/Toast';
import { paymentService, type BillingStatus } from '@/services/payment.service';
import { extractApiError } from '@/utils/apiError';
import { queryKeys } from '@/lib/queryKeys';

const planFeatures = [
  'RoomReview scores and local comparisons',
  'Downloadable professional PDF reports',
  'Access to postcode and borough data',
];

const formatPrice = (amount: number) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    maximumFractionDigits: 2,
  }).format(amount);

const PricingPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const [processingPlan, setProcessingPlan] = useState<string | null>(null);
  const [earlyAccessDiscountEligible, setEarlyAccessDiscountEligible] = useState(false);
  const [promoCode, setPromoCode] = useState('');
  const [promoFeedback, setPromoFeedback] = useState<{ applied: true } | { applied: false; message: string } | null>(null);
  const [isCheckingPromo, setIsCheckingPromo] = useState(false);
  const [billingLoaded, setBillingLoaded] = useState(false);
  const handledCheckoutPlan = useRef<string | null>(null);
  const planQuery = useQuery({
    queryKey: queryKeys.subscriptionPlans,
    queryFn: paymentService.getSubscriptionPlans,
  });
  const plans = planQuery.data;

  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    let cancelled = false;
    void paymentService.getBilling()
      .then((billing: BillingStatus) => {
        if (!cancelled) setEarlyAccessDiscountEligible(billing.earlyAccessDiscountEligible);
      })
      .catch((error) => {
        if (!cancelled) showToast(extractApiError(error), 'error');
      })
      .finally(() => {
        if (!cancelled) setBillingLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, isAuthenticated, showToast]);

  const startCheckout = useCallback(async (planId: string) => {
    setProcessingPlan(planId);
    try {
      const checkoutUrl = await paymentService.createSubscriptionCheckout(planId, promoCode.trim() || undefined);
      if (checkoutUrl) {
        window.location.assign(checkoutUrl);
      } else {
        showToast('Your account already has an active subscription.', 'error');
        setProcessingPlan(null);
      }
    } catch (error) {
      showToast(extractApiError(error), 'error');
      setProcessingPlan(null);
    }
  }, [promoCode, showToast]);

  useEffect(() => {
    const planId = searchParams.get('checkoutPlan');
    if (authLoading || !isAuthenticated || !billingLoaded || !planId || !plans?.some((plan) => plan.id === planId)
      || handledCheckoutPlan.current === planId) {
      return;
    }

    handledCheckoutPlan.current = planId;
    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete('checkoutPlan');
    setSearchParams(nextSearchParams, { replace: true });
    if (!earlyAccessDiscountEligible) void startCheckout(planId);
  }, [authLoading, billingLoaded, earlyAccessDiscountEligible, isAuthenticated, plans, searchParams, setSearchParams, startCheckout]);

  const handleBuySubscription = (planId: string) => {
    if (!isAuthenticated) {
      navigate(`/login?subscriptionPlan=${encodeURIComponent(planId)}`);
      return;
    }
    void startCheckout(planId);
  };

  const applyPromoCode = async () => {
    const code = promoCode.trim();
    if (!code || isCheckingPromo || processingPlan !== null) return;
    setIsCheckingPromo(true);
    setPromoFeedback(null);
    try {
      await paymentService.validateSubscriptionPromoCode(code);
      setPromoFeedback({ applied: true });
    } catch (error) {
      setPromoFeedback({ applied: false, message: extractApiError(error) });
    } finally {
      setIsCheckingPromo(false);
    }
  };

  return (
  <main className="min-h-screen bg-[#F8F4F1] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
    <div className="mx-auto max-w-6xl">
      <section aria-labelledby="agent-sign-up-heading" className="mx-auto max-w-3xl text-center">
        <h1 id="agent-sign-up-heading" className="text-3xl font-black tracking-tight text-[#1A2B3C] sm:text-4xl">
          Property intelligence for every agent Join 50+ agency
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-600 sm:text-base">
          Generate professional area reports and give clients the local insights they need to make confident property decisions.
        </p>
        <a
          href="#pricing-plans"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-[#A20B0B] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#810707] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A20B0B]"
        >
          Choose your plan
        </a>
      </section>

      {earlyAccessDiscountEligible && (
        <form className="mx-auto mt-6 max-w-sm text-sm" onSubmit={(event) => {
          event.preventDefault();
          void applyPromoCode();
        }}>
          <label htmlFor="first-month-promo" className="font-semibold">First-month promo code</label>
          <div className="mt-2 flex gap-2">
            <input
              id="first-month-promo"
              value={promoCode}
              onChange={(event) => {
                setPromoCode(event.target.value);
                setPromoFeedback(null);
              }}
              disabled={isCheckingPromo || processingPlan !== null}
              aria-describedby={promoFeedback ? 'promo-feedback' : undefined}
              aria-invalid={promoFeedback?.applied === false}
              maxLength={80}
              className="min-w-0 flex-1 rounded-lg border border-[#E5DCD5] bg-white px-3 py-2"
            />
            <button
              type="submit"
              disabled={!promoCode.trim() || isCheckingPromo || promoFeedback?.applied || processingPlan !== null}
              className="rounded-lg border border-[#A20B0B] px-4 py-2 font-semibold text-[#A20B0B] enabled:hover:bg-white disabled:opacity-60"
            >
              {isCheckingPromo ? 'Checking…' : 'Apply'}
            </button>
          </div>
          {promoFeedback?.applied && (
            <p id="promo-feedback" role="status" className="mt-2 flex items-center gap-1.5 font-medium text-emerald-800">
              <Check aria-hidden="true" className="h-4 w-4 shrink-0" />
              Code applied. 50% off your first payment.
            </p>
          )}
          {promoFeedback?.applied === false && (
            <p id="promo-feedback" role="alert" className="mt-2 text-red-700">{promoFeedback.message}</p>
          )}
        </form>
      )}
      <div id="pricing-plans" className="mt-10 grid scroll-mt-8 items-stretch gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {planQuery.isPending && <p role="status" className="col-span-full text-center text-slate-600">Loading subscription plans…</p>}
        {planQuery.isError && (
          <div className="col-span-full text-center">
            <p role="alert" className="text-red-700">Subscription plans could not be loaded.</p>
            <button type="button" className="mt-2 underline" onClick={() => void planQuery.refetch()}>Try again</button>
          </div>
        )}
        {plans?.map(({ id, users, amount, monthlyReports, name }) => {
          const Icon = id === 'individual' ? UserRound : id === 'branch' ? Building2 : UsersRound;
          const popular = id === 'small-team';
          const total = amount / 100;
          return (
          <section
            key={id}
            aria-labelledby={`plan-${id}-title`}
            className={`relative flex min-h-[400px] flex-col rounded-2xl border bg-white px-5 pb-5 pt-6 shadow-sm sm:px-6 md:min-h-[410px] ${
              popular
                ? 'border-[#A20B0B] md:scale-[1.025] md:shadow-md'
                : 'border-[#E5DCD5]'
            }`}
          >
            {popular && (
              <div className="absolute inset-x-0 top-0 flex h-7 -translate-y-px items-center justify-center gap-1 rounded-t-[15px] bg-[#A20B0B] text-xs font-bold text-white">
                <Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                Most Popular
              </div>
            )}

            <div className={`flex items-center gap-3 ${popular ? 'mt-5' : ''}`}>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#FBF1EC] text-[#A20B0B]">
                <Icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <h2 id={`plan-${id}-title`} className="font-bold text-[#1A2B3C]">
                  {name}
                </h2>
              </div>
            </div>

            <p className="mt-5 border-b border-[#ECE7E3] pb-3 text-3xl font-black text-[#A20B0B]">
              {formatPrice(total)}
              <span className="ml-2 text-sm font-medium text-slate-500">
                / month
              </span>
            </p>
            <p className="mt-3 text-sm font-bold text-[#1A2B3C]">
              {monthlyReports} reports per billing cycle
            </p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Unused reports expire at the end of each billing cycle.
            </p>

            <ul className="mt-3 space-y-2 text-xs leading-4 text-slate-600 sm:text-sm">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-[#B23A3A]" aria-hidden="true" />
                {users === 1 ? '1 user' : `Up to ${users} users, including the account owner`}
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-[#B23A3A]" aria-hidden="true" />
                Monthly subscription
              </li>
            </ul>

            <ul className="mt-5 space-y-2 text-xs leading-4 text-slate-600 sm:text-sm">
              {planFeatures.map((feature) => (
                <li key={feature} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#B23A3A]" aria-hidden="true" />
                  {feature}
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={() => handleBuySubscription(id)}
              disabled={processingPlan !== null || isCheckingPromo}
              className="mt-auto block w-full rounded-lg bg-[#A20B0B] px-5 py-3 text-center text-sm font-bold text-white transition-colors hover:bg-[#810707] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A20B0B] focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-70"
            >
              {processingPlan === id ? 'Redirecting to checkout...' : 'Buy Subscription'}
            </button>
          </section>
          );
        })}
      </div>

      <section className="mt-6 rounded-2xl border border-[#E5DCD5] bg-white p-6 text-center">
        <h2 className="font-bold text-[#1A2B3C]">One-off postcode report · £4.50</h2>
        <p className="mt-2 text-sm text-slate-600">Buy a single postcode report without a subscription.</p>
        <Link to="/report?purchase=one-off#form" className="mt-4 inline-block rounded-lg bg-[#A20B0B] px-5 py-3 text-sm font-semibold text-white">
          Choose a postcode
        </Link>
      </section>
      <aside className="mt-6 flex flex-col items-center justify-center gap-2 border-t border-[#E5DCD5] pt-4 text-center text-xs leading-5 text-slate-600 sm:flex-row sm:gap-3">
        <UsersRound className="h-5 w-5 shrink-0 text-[#B23A3A]" aria-hidden="true" />
        <p>
          Need more than 10 users?{' '}
          <Link to="/contact" className="font-semibold text-[#A20B0B] underline underline-offset-2">
            Contact us for agency pricing
          </Link>
          .
        </p>
      </aside>
    </div>
  </main>
  );
};

export default PricingPage;
