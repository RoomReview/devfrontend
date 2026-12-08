import { Link } from "react-router-dom";
import MyReviewsPanel from "@/components/account/MyReviewsPanel";
import { Body, H1 } from "@/components/common/Typography";
import { useAuth } from "@/hooks/useAuth";

export default function MyReviewsPage() {
  const { user, loading, isAuthenticated } = useAuth();

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <Link to="/account" className="text-sm font-semibold text-[#8B0202] underline">
        Back to account
      </Link>
      <H1 className="mb-6 mt-3 text-[#1A2B3C]">My reviews</H1>
      {loading ? (
        <Body role="status">Loading your account...</Body>
      ) : isAuthenticated ? (
        <MyReviewsPanel userId={user?.userId} />
      ) : (
        <Link to="/login" className="text-sm font-semibold text-[#8B0202] underline">
          Sign in to view your reviews
        </Link>
      )}
    </main>
  );
}
