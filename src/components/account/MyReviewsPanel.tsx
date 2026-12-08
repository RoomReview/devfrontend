import { Link } from "react-router-dom";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useMyReviews } from "@/hooks/reviews/useReviews";
import { reviewService } from "@/services/review.service";
import { queryKeys } from "@/lib/queryKeys";
import { postcodePath } from "@/utils/helpers";
import Button from "@/components/common/Button";
import { H3, Body, Small } from "@/components/common/Typography";

interface MyReviewsPanelProps {
  userId: string | undefined;
  preview?: boolean;
}

export default function MyReviewsPanel({ userId, preview = false }: MyReviewsPanelProps) {
  const queryClient = useQueryClient();
  const {
    data: myReviews = [],
    isLoading: reviewsLoading,
    isError: reviewsLoadFailed,
    refetch: refetchReviews,
  } = useMyReviews(userId);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const [reviewActionError, setReviewActionError] = useState<string | null>(
    null,
  );

  const deleteReview = async (reviewId: string) => {
    if (!window.confirm("Delete this review? This cannot be undone.")) return;

    setDeletingReviewId(reviewId);
    setReviewActionError(null);
    try {
      await reviewService.delete(reviewId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.myReviews });
      queryClient.invalidateQueries({ queryKey: queryKeys.reviews });
    } catch {
      setReviewActionError(
        "We could not delete this review. Please try again.",
      );
    } finally {
      setDeletingReviewId(null);
    }
  };

  const visibleReviews = preview ? myReviews.slice(0, 3) : myReviews;

  return (
    <div className="rounded-[24px] border border-[#E5DCD5] bg-white p-6 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        {preview && <H3 className="text-[#1A2B3C]">My reviews</H3>}
        <div className="flex flex-wrap items-center gap-4">
          {preview && myReviews.length > 3 && (
            <Link
              to="/account/reviews"
              className="text-sm font-semibold text-[#8B0202] underline"
            >
              View all reviews ({myReviews.length})
            </Link>
          )}
          <Link
            to="/postcode-search"
            className="text-sm font-semibold text-[#8B0202] underline"
          >
            Write a review
          </Link>
        </div>
      </div>
      {reviewActionError && (
        <Body className="mb-3 text-[#8B0202]" role="alert">
          {reviewActionError}
        </Body>
      )}
      {reviewsLoadFailed ? (
        <div className="space-y-3">
          <Body className="text-[#8B0202]">
            We could not load your reviews. Please try again.
          </Body>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void refetchReviews()}
          >
            Try again
          </Button>
        </div>
      ) : reviewsLoading ? (
        <Body>Loading your reviews...</Body>
      ) : myReviews.length === 0 ? (
        <Body>
          You have not submitted any reviews yet. Share your experience
          from a postcode page.
        </Body>
      ) : (
        <ul className="space-y-4">
          {visibleReviews.map((review) => {
            const statusLabel =
              review.status === "APPROVED"
                ? "Published"
                : review.status === "REJECTED"
                  ? "Not published"
                  : "Pending moderation";
            const statusClass =
              review.status === "APPROVED"
                ? "bg-green-100 text-green-800"
                : review.status === "REJECTED"
                  ? "bg-red-100 text-red-800"
                  : "bg-amber-100 text-amber-900";

            return (
              <li
                key={review.review_id}
                className="border-t border-[#E5DCD5] pt-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <H3 className="text-[#1A2B3C]">{review.title}</H3>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass}`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <Small className="block text-[#6B7280]">
                      {review.postcodes?.code ? (
                        <Link
                          to={postcodePath(review.postcodes.code)}
                          className="font-semibold text-[#8B0202] underline"
                        >
                          {review.postcodes.code}
                        </Link>
                      ) : (
                        "Postcode unavailable"
                      )}
                      {" · "}Submitted{" "}
                      {new Date(review.created_at).toLocaleDateString(
                        "en-GB",
                      )}
                    </Small>
                    {review.incentivized && (
                      <Small className="mt-2 block text-[#6B7280]">
                        Incentivized review: a partner offer could be
                        selected after approval.
                      </Small>
                    )}
                    <Body className="mt-2 whitespace-pre-wrap">
                      {review.content}
                    </Body>
                    {review.status === "REJECTED" &&
                      review.rejection_reason && (
                        <Small className="mt-2 block text-[#8B0202]">
                          Moderation note: {review.rejection_reason}
                        </Small>
                      )}
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    isLoading={deletingReviewId === review.review_id}
                    onClick={() => void deleteReview(review.review_id)}
                    aria-label={`Delete review: ${review.title}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Delete
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
