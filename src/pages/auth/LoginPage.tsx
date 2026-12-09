import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AuthContainer from '../../components/layout/AuthContainer';
import Input from '../../components/common/Input';
import Button from '../../components/common/Button';
import Logo from '../../components/common/Logo';
import { H2, Body } from '../../components/common/Typography';
import { GoogleIcon, FacebookIcon } from '../../components/common/Icons';
import backgroundImage from '../../assets/bgimage.jpg';
import { useLogin } from '@/hooks/auth/useLogin';
import { getSafePostcodeReturnTo, SSO_REPORT_RETURN_KEY } from '@/utils/helpers';
import { extractApiError } from '@/utils/apiError';
import { API_BASE, ENABLE_FACEBOOK_SSO, ENABLE_GOOGLE_SSO } from '@/config/api.config';

const LoginPage = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [loginError, setLoginError] = useState('');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { mutate: login, isPending } = useLogin();
  const subscriptionPlan = searchParams.get('subscriptionPlan');
  const teamInviteToken = searchParams.get('teamInviteToken');
  const returnTo = getSafePostcodeReturnTo(searchParams.get('returnTo'));

  const startSsoLogin = (provider: 'google' | 'facebook') => {
    if (returnTo) sessionStorage.setItem(SSO_REPORT_RETURN_KEY, returnTo);
    else sessionStorage.removeItem(SSO_REPORT_RETURN_KEY);
    window.location.assign(`${API_BASE}/sso/${provider}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (!email.includes('@')) {
      setEmailError('Please enter a valid email address');
      return;
    }
    setEmailError('');

    login(
      { email: email.trim(), password },
      {
        onSuccess: () => navigate(
          teamInviteToken
            ? `/team-invite?token=${encodeURIComponent(teamInviteToken)}`
            : subscriptionPlan
            ? `/pricing?checkoutPlan=${encodeURIComponent(subscriptionPlan)}`
            : returnTo ?? '/account',
        ),
        onError: (error) => setLoginError(extractApiError(error)),
      },
    );
  };

  return (
    <AuthContainer backgroundImage={backgroundImage}>
      <div className="mb-6 sm:mb-10">
        <Logo size="sm" linkTo="/" />
      </div>

      <H2 className="mb-2 text-primary text-2xl sm:text-3xl">Welcome back</H2>
      <Body className="mb-6 sm:mb-8 text-sm sm:text-base">
        Don't have an account?{' '}
        <Link
          to={teamInviteToken
            ? `/register?inviteToken=${encodeURIComponent(teamInviteToken)}&email=${encodeURIComponent(searchParams.get('teamInviteEmail') ?? '')}`
            : subscriptionPlan
            ? `/register?subscriptionPlan=${encodeURIComponent(subscriptionPlan)}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`
            : returnTo ? `/register?returnTo=${encodeURIComponent(returnTo)}` : '/register'}
          className="text-primary font-semibold hover:underline"
        >
          Sign Up
        </Link>
      </Body>

      <form noValidate onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
        <Input
          label="Email"
          type="email"
          placeholder="Email@domain.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          error={emailError}
        />

        <div>
          <Input
            label="Password"
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <div className="text-right mt-2">
            <Link to="/forgot-password" className="text-sm text-secondary font-medium hover:underline">
              Forgot password?
            </Link>
          </div>
        </div>

        {loginError && <p role="alert" className="text-sm font-medium text-red-700">{loginError}</p>}
        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending ? 'SIGNING IN...' : 'SIGN IN'}
        </Button>
      </form>

      <div className="flex items-center my-4 sm:my-6">
        <div className="flex-1 border-t border-gray-light"></div>
        <span className="px-3 sm:px-4 text-xs sm:text-sm text-gray-dark/50">Or Sign In with</span>
        <div className="flex-1 border-t border-gray-light"></div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
        <Button
          variant="outline"
          className="flex-1"
          type="button"
          disabled={!ENABLE_GOOGLE_SSO}
          onClick={() => startSsoLogin('google')}
        >
          <GoogleIcon />
          <span className="text-sm sm:text-base">GOOGLE</span>
        </Button>
        <Button
          variant="outline"
          className="flex-1"
          type="button"
          disabled={!ENABLE_FACEBOOK_SSO}
          onClick={() => startSsoLogin('facebook')}
        >
          <FacebookIcon />
          <span className="text-sm sm:text-base">FACEBOOK</span>
        </Button>
      </div>
    </AuthContainer>
  );
};

export default LoginPage;
