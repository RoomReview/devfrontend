import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { 
  Search, 
  ChevronLeft, 
  ChevronRight, 
  Share2,
  Plus,
  Upload,
  Trash2,
  X,
} from 'lucide-react';
import { blogService, type BlogPost } from '@/services/blog.service';
import { newsletterService } from '@/services/newsletter.service';
import { trackAnalyticsEvent } from '@/lib/cookieConsent';
import { extractApiError } from '@/utils/apiError';
import SeoMetadata from '@/components/common/SeoMetadata';
import { useAuth } from '@/hooks/useAuth';
import { canCreateBlogPost, canManageBlogPosts } from '@/lib/adminAccess';
import BlogContentEditor from '@/components/blog/BlogContentEditor';
import {
  extractBlogDocumentContent,
  getBlogDocumentType,
  MAX_BLOG_DOCUMENT_SIZE,
  readBlogPdf,
} from '@/utils/blogDocumentImport';
import BlogPdfAttachment from '@/components/blog/BlogPdfAttachment';

const allowedWordPressTags = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i',
  'a', 'blockquote', 'br', 'figure', 'img', 'figcaption', 'hr', 'span', 'table', 'u', 's', 'del',
  'thead', 'tbody', 'tr', 'th', 'td', 'pre', 'code', 'h5', 'h6',
]);
const allowedWordPressImageHosts = new Set([
  'roomreview.co.uk',
  'www.roomreview.co.uk',
  'images.unsplash.com',
]);

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const sanitizeWordPressContent = (html: string) => {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const serialize = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent ?? '');
    if (!(node instanceof Element)) return '';

    const tag = node.tagName.toLowerCase();
    if (['script', 'style', 'iframe', 'object', 'embed', 'form'].includes(tag)) return '';
    const children = Array.from(node.childNodes).map(serialize).join('');
    if (!allowedWordPressTags.has(tag)) return children;

    let attributes = '';
    if (tag === 'a') {
      const href = node.getAttribute('href');
      if (href) {
        try {
          const url = new URL(href, 'https://roomreview.co.uk');
          if (['https:', 'http:', 'mailto:'].includes(url.protocol)) attributes = ' href="' + escapeHtml(url.href) + '"';
        } catch {
          attributes = '';
        }
      }
    } else if (tag === 'span') {
      const fontSize =
        node instanceof HTMLElement ? node.style.fontSize : '';
      if (/^(?:[8-9]|[1-8]\d|9[0-6])px$/.test(fontSize)) {
        attributes = ` style="font-size:${fontSize}"`;
      }
    } else if (tag === 'img') {
      const src = node.getAttribute('src');
      const widthValue = node.getAttribute('data-width')
        ?? (node.getAttribute('width')?.match(/^\d+$/) ? `${node.getAttribute('width')}px` : null);
      const parsedWidth = Number.parseFloat(widthValue ?? '');
      const width =
        widthValue &&
        /^\d+(?:\.\d+)?(?:px|%)$/.test(widthValue) &&
        Number.isFinite(parsedWidth) &&
        parsedWidth > 0
          ? widthValue
          : '100%';
      const heightValue = node.getAttribute('data-height');
      const parsedHeight = Number.parseFloat(heightValue ?? '');
      const height =
        heightValue &&
        /^\d+(?:\.\d+)?px$/.test(heightValue) &&
        Number.isFinite(parsedHeight) &&
        parsedHeight > 0
          ? heightValue
          : null;
      const alignValue = node.getAttribute('data-align');
      const align = ['left', 'center', 'right'].includes(alignValue ?? '')
        ? alignValue
        : 'center';
      const margin =
        align === 'left' ? '0 auto 0 0' : align === 'right' ? '0 0 0 auto' : '0 auto';
      const imageAttributes = ` alt="${escapeHtml(node.getAttribute('alt') ?? '')}" data-width="${width}"${height ? ` data-height="${height}"` : ''} data-align="${align}" loading="lazy" decoding="async" style="display:block;width:${width};max-width:100%;height:auto;margin:${margin}"`;
      if (src && /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(src)) {
        attributes = ` src="${src}"${imageAttributes}`;
      } else if (src) {
        try {
          const url = new URL(src, 'https://roomreview.co.uk');
          if (url.protocol === 'https:' && allowedWordPressImageHosts.has(url.hostname)) attributes = ` src="${escapeHtml(url.href)}"${imageAttributes}`;
        } catch {
          attributes = '';
        }
      }
    }

    if (tag === 'img' && !attributes) return '';
    if (tag === 'br' || tag === 'hr' || tag === 'img') return '<' + tag + attributes + '>';
    return '<' + tag + attributes + '>' + children + '</' + tag + '>';
  };

  return Array.from(parsed.body.childNodes).map(serialize).join('');
};

const getWordPressExcerpt = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() ?? '';

const isDatabaseBlogPost = (post: BlogPost) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(post.id);

export const BlogPlatform: React.FC = () => {
  const [searchParams] = useSearchParams();
  const requestedPostId = searchParams.get('post');
  const { slug, previewId } = useParams<{ slug?: string; previewId?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedPostDetails, setSelectedPostDetails] = useState<BlogPost | null>(null);
  const [selectedPostLoading, setSelectedPostLoading] = useState(false);
  const [selectedPostError, setSelectedPostError] = useState<string | null>(null);
  const [isUploadEditorOpen, setIsUploadEditorOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [loadingEditId, setLoadingEditId] = useState<string | null>(null);
  const [editError, setEditError] = useState('');

  const openArticleEditor = async (post: BlogPost) => {
    setEditError('');
    setLoadingEditId(post.id);
    try {
      setEditingPost(await (isDatabaseBlogPost(post)
        ? blogService.getPost(post.id)
        : blogService.getWordPressPostForEditing(post.id)));
    } catch (error) {
      setEditError(extractApiError(error));
    } finally {
      setLoadingEditId(null);
    }
  };
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;
    void blogService.getPosts()
      .then((response) => {
        if (isCurrent) setPosts(response.data);
      })
      .catch(() => {
        if (isCurrent) setLoadError('Blog articles could not be loaded. Please try again later.');
      })
      .finally(() => {
        if (isCurrent) setLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  const selectedPostSummary = posts.find((post) => slug
    ? post.slug === slug
    : post.id === requestedPostId);
  const selectedPost = selectedPostDetails && (
    (slug && selectedPostDetails.slug === slug)
    || selectedPostDetails.id === selectedPostSummary?.id
    || selectedPostDetails.id === requestedPostId
    || selectedPostDetails.id === previewId
  )
    ? selectedPostDetails
    : selectedPostSummary;

  useEffect(() => {
    if (!slug && !requestedPostId && !previewId) {
      setSelectedPostDetails(null);
      setSelectedPostError(null);
      setSelectedPostLoading(false);
      return;
    }

    let isCurrent = true;
    setSelectedPostLoading(true);
    setSelectedPostError(null);
    let loadPost: Promise<BlogPost>;
    if (previewId) {
      loadPost = blogService.getDraftPreview(previewId);
    } else if (slug) {
      loadPost = blogService.getPostBySlug(slug);
    } else if (requestedPostId) {
      loadPost = blogService.getPost(requestedPostId);
    } else {
      return;
    }
    void loadPost
      .then((post) => {
        if (isCurrent) setSelectedPostDetails(post);
      })
      .catch(() => {
        if (isCurrent) {
          setSelectedPostDetails(null);
          setSelectedPostError(
            previewId
              ? 'This draft preview is unavailable. Sign in with blog access and try again.'
              : 'This article could not be loaded. Please try again later.',
          );
        }
      })
      .finally(() => {
        if (isCurrent) setSelectedPostLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [previewId, requestedPostId, slug]);
  useEffect(() => {
    if (!requestedPostId || slug) return;
    const post = selectedPostSummary ?? selectedPostDetails;
    if (post) {
      navigate(`/blog/${post.slug}`, { replace: true });
    }
  }, [navigate, requestedPostId, selectedPostDetails, selectedPostSummary, slug]);
  const normalizeSearchText = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const normalizedQuery = normalizeSearchText(searchQuery);
  const categories = [...new Set(posts.flatMap((post) => post.categories))].sort((first, second) => first.localeCompare(second));
  const filteredPosts = posts
    .filter((post) => activeCategory === 'All' || post.categories.includes(activeCategory))
    .filter((post) => normalizeSearchText(`${post.title} ${getWordPressExcerpt(post.excerpt)} ${post.categories.join(' ')} ${post.tags.join(' ')}`).includes(normalizedQuery))
    .sort((first, second) => {
      const dateDifference = Date.parse(first.date) - Date.parse(second.date);
      return sortOrder === 'newest' ? -dateDifference : dateDifference;
    });
  const pageSize = 6;
  const pageCount = Math.max(1, Math.ceil(filteredPosts.length / pageSize));
  const visiblePosts = filteredPosts.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selectedPostUrl = selectedPost?.link ?? `${window.location.origin}/blog`;
  const encodedPostUrl = encodeURIComponent(selectedPostUrl);
  const encodedPostTitle = encodeURIComponent(selectedPost?.title ?? 'RoomReview Blog');
  const articleDescription = selectedPost
    ? getWordPressExcerpt(selectedPost.excerpt).slice(0, 160)
    : 'Read RoomReview guides on UK renting, property decisions, neighbourhoods and local housing data.';
  const articlePath = selectedPost
    ? previewId
      ? `/blog/preview/${encodeURIComponent(previewId)}`
      : `/blog/${encodeURIComponent(selectedPost.slug)}`
    : '/blog';
  const handleDeletePost = async (post: BlogPost) => {
    if (!window.confirm(`Permanently delete "${post.title}"? This cannot be undone.`)) {
      return;
    }

    setDeletingPostId(post.id);
    setDeleteError(null);
    try {
      await blogService.deletePost(post.id);
      setPosts((current) => current.filter((existing) => existing.id !== post.id));
      const remainingFilteredPosts = filteredPosts.filter(
        (existing) => existing.id !== post.id,
      );
      setCurrentPage((page) =>
        Math.min(page, Math.max(1, Math.ceil(remainingFilteredPosts.length / pageSize))),
      );
    } catch (error) {
      setDeleteError(extractApiError(error));
    } finally {
      setDeletingPostId(null);
    }
  };

  return (
    <div className="min-h-screen bg-white font-sans text-[#2B363B] antialiased">
      <SeoMetadata
        title={selectedPost ? `${selectedPost.title} | RoomReview` : 'RoomReview Blog | Renting and Neighbourhood Guides'}
        description={articleDescription}
        path={articlePath}
        noIndex={Boolean(previewId)}
      />
      
      {/* ---------------- DEEP ARTICLE VIEW ---------------- */}
      {selectedPost ? (
        <article className="mx-auto max-w-[840px] px-6 py-12 space-y-10">
          {previewId && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900" role="status">
              Draft preview this article is not published and is only visible to users with blog access.
            </p>
          )}
          
          {/* Breadcrumb / Back Navigation */}
          <Link
            to="/blog"
            replace
            className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-gray-500 transition hover:text-[#8B0000]"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Back to Blog</span>
          </Link>

          {/* Header Section */}
          <header className="space-y-4">
            <time dateTime={selectedPost.date} className="block text-xs font-medium text-gray-400">
              {new Date(selectedPost.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
            </time>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#1A202C] sm:text-4xl leading-tight">
              {selectedPost.title}
            </h1>
            <p className="text-sm text-gray-500">
              Written by: <span className="font-semibold text-gray-700">{selectedPost.author || 'RoomReview Team'}</span>
            </p>
            {!previewId && canManageBlogPosts(user) && (
              <button
                type="button"
                disabled={loadingEditId !== null}
                onClick={() => void openArticleEditor(selectedPost)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60"
              >
                {loadingEditId === selectedPost.id ? 'Loading article?' : 'Edit article'}
              </button>
            )}
          </header>

          {/* Hero Image */}
          {selectedPost.image && (
            <div className="relative overflow-hidden rounded-2xl shadow-md">
              <img 
                src={selectedPost.image} 
                alt={selectedPost.title} 
                className="h-[380px] w-full object-cover"
              />
            </div>
          )}

          {/* Article Body Content */}
          {selectedPost.content ? (
            <div
              className="wordpress-content text-base leading-relaxed text-[#4A5568]"
              dangerouslySetInnerHTML={{ __html: sanitizeWordPressContent(selectedPost.content) }}
            />
          ) : selectedPost.pdfFilename ? null : selectedPostLoading ? (
            <p role="status" className="text-sm text-gray-500">Loading article...</p>
          ) : slug || requestedPostId ? (
            <main className="mx-auto max-w-[840px] px-6 py-12" role={selectedPostError ? 'alert' : 'status'}>
              {selectedPostError ?? 'Loading article...'}
            </main>
          ) : (
            <p role="alert" className="text-sm text-red-700">
              {selectedPostError ?? 'This article does not have any content yet.'}{' '}
              {selectedPostError && (
                <a href={selectedPost.link} className="font-semibold underline">Read it on RoomReview</a>
              )}
            </p>
          )}

          {selectedPost.pdfFilename && <BlogPdfAttachment post={selectedPost} draft={Boolean(previewId)} />}

          {/* Social Share & Tags Footer */}
          {!previewId && <div className="space-y-6 pt-6 border-t border-gray-100">
            <div className="space-y-2">
              <span className="block text-sm font-bold text-[#1A202C]">Spread the word</span>
              <div className="flex items-center gap-2">
                <a aria-label="Share on Facebook" href={`https://www.facebook.com/sharer/sharer.php?u=${encodedPostUrl}`} target="_blank" rel="noreferrer" className="flex h-9 items-center gap-2 rounded-full bg-blue-600 px-3 text-xs font-semibold text-white transition hover:opacity-90">
                  <Share2 aria-hidden="true" className="h-4 w-4" /> Facebook
                </a>
                <a aria-label="Share on LinkedIn" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedPostUrl}`} target="_blank" rel="noreferrer" className="flex h-9 items-center gap-2 rounded-full bg-[#0A66C2] px-3 text-xs font-semibold text-white transition hover:opacity-90">
                  <Share2 aria-hidden="true" className="h-4 w-4" /> LinkedIn
                </a>
                <a aria-label="Share on X" href={`https://twitter.com/intent/tweet?url=${encodedPostUrl}&text=${encodedPostTitle}`} target="_blank" rel="noreferrer" className="flex h-9 items-center gap-2 rounded-full bg-black px-3 text-xs font-semibold text-white transition hover:opacity-90">
                  <Share2 aria-hidden="true" className="h-4 w-4" /> X
                </a>
              </div>
            </div>

            {/* Post Tag Badges */}
            <div className="flex flex-wrap gap-2 pt-2">
              {[...selectedPost.categories, ...selectedPost.tags].map((tag, idx) => (
                <span key={idx} className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">
                  {tag}
                </span>
              ))}
            </div>
          </div>}

          {/* Newsletter Section */}
          {!previewId && <NewsletterBanner />}

        </article>
      ) : previewId ? (
        <main className="mx-auto max-w-[840px] px-6 py-12" role={selectedPostError ? 'alert' : 'status'}>
          {selectedPostError ?? 'Loading draft preview...'}
        </main>
      ) : (

        /* ---------------- BLOG OVERVIEW / MAIN FEED ---------------- */
        <main className="mx-auto max-w-[1100px] px-6 py-12 space-y-16">
          
          {/* Header Banner */}
          <section className="grid grid-cols-1 items-center gap-12 lg:grid-cols-2">
            <div className="space-y-6">
              <h1 className="text-4xl font-extrabold tracking-tight text-[#1A202C] sm:text-5xl">
                Our Blog
              </h1>
              <div className="space-y-4 text-base text-[#5F6D7A] leading-relaxed max-w-[480px]">
                <p>
                  Welcome to the <strong className="text-[#1A202C]">RoomReview Blog</strong> – your go-to hub for smarter, safer renting in the UK.
                </p>
                <p>
                  Whether you're checking a landlord's credentials, fighting to get your deposit back, or simply learning your rights under the latest Renters Reform Bill, we're here to guide you through every step.
                </p>
                <p>
                  Our articles combine expert advice, legal know-how, and real tenant experiences to help you rent with confidence and avoid common pitfalls. From spotting scams to discovering your ideal neighbourhood, RoomReview empowers you to make informed decisions – and share your own experiences to help others.
                </p>
              </div>
            </div>

            {/* Banner Image */}
            <div className="overflow-hidden rounded-3xl shadow-lg">
              <img 
                src="https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?w=1000&auto=format&fit=crop&q=80" 
                alt="London River Thames View" 
                className="h-[320px] w-full object-cover"
              />
            </div>
          </section>

          {/* Explore Blog Header + Search + Filters */}
          <section className="space-y-8">
            <div className="text-center space-y-4">
              <h2 className="text-3xl font-extrabold text-[#1A202C]">
                Explore blog
              </h2>
              {canCreateBlogPost(user) && (
                <button
                  type="button"
                  onClick={() => setIsUploadEditorOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#8B0000] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#700000]"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  Upload blog
                </button>
              )}
              
              {/* Search Box */}
              <div className="mx-auto max-w-[500px]">
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search blog (e.g. B2R or Renters' Rights Act)"
                    className="w-full rounded-2xl border border-gray-200 py-3 pl-11 pr-4 text-base shadow-sm transition focus:border-[#8B0000] focus:outline-none focus:ring-1 focus:ring-[#8B0000]"
                  />
                </div>
              </div>
            </div>

            {/* Category Tags & Sort Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4">
              <div className="flex flex-wrap items-center gap-2">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    aria-pressed={activeCategory === cat}
                    onClick={() => {
                      setActiveCategory(activeCategory === cat ? 'All' : cat);
                      setCurrentPage(1);
                    }}
                    className={`rounded-xl px-4 py-1.5 text-sm font-semibold transition ${
                      activeCategory === cat 
                        ? 'bg-[#8B0000] text-white shadow-sm' 
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-sm font-medium text-gray-500">
                <span>Sort by</span>
                <select
                  value={sortOrder}
                  onChange={(event) => {
                    setSortOrder(event.target.value as 'newest' | 'oldest');
                    setCurrentPage(1);
                  }}
                  className="rounded-lg border border-gray-200 bg-white px-2 py-2 font-semibold text-[#1A202C]"
                >
                  <option value="newest">Date (newest first)</option>
                  <option value="oldest">Date (oldest first)</option>
                </select>
              </label>
            </div>

            {/* Blog Post Grid */}
            {deleteError && (
              <p className="rounded-lg bg-red-50 p-3 text-sm font-semibold text-red-800" role="alert">
                {deleteError}
              </p>
            )}
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {visiblePosts.map((post) => (
                <article
                  key={post.id}
                  className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm transition hover:shadow-md"
                >
                  <Link
                    to={`/blog/${post.slug}`}
                    className="group flex cursor-pointer flex-col justify-between"
                  >
                    {post.image && (
                      <div className="h-44 w-full overflow-hidden">
                        <img
                          src={post.image}
                          alt={post.title}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      </div>
                    )}

                    <div className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <time dateTime={post.date} className="text-gray-400 font-medium">
                          {new Date(post.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </time>
                        {post.categories.slice(0, 2).map((tag, tIdx) => (
                          <span key={tIdx} className="rounded bg-gray-100 px-2 py-0.5 font-semibold text-gray-600">
                            {tag}
                          </span>
                        ))}
                      </div>

                      <h3 className="text-base font-bold text-[#1A202C] leading-snug transition group-hover:text-[#8B0000]">
                        {post.title}
                      </h3>

                      <p className="text-sm text-[#718096] leading-relaxed line-clamp-3">
                        {getWordPressExcerpt(post.excerpt)}
                      </p>
                    </div>
                  </Link>
                  {canManageBlogPosts(user) && (
                    <div className="flex flex-wrap gap-2 px-5 pb-5">
                      <button
                        type="button"
                        disabled={loadingEditId !== null}
                        onClick={() => void openArticleEditor(post)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60"
                      >
                        {loadingEditId === post.id ? 'Loading article…' : 'Edit article'}
                      </button>
                      {isDatabaseBlogPost(post) && (
                        <button
                          type="button"
                          disabled={deletingPostId === post.id}
                          onClick={() => void handleDeletePost(post)}
                          className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <Trash2 aria-hidden="true" className="h-4 w-4" />
                          {deletingPostId === post.id ? 'Deleting…' : 'Delete blog'}
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>

            {loading && (
              <p className="py-8 text-center text-sm text-gray-500" role="status">Loading articles from WordPress...</p>
            )}
            {loadError && (
              <p className="py-8 text-center text-sm text-red-700" role="alert">{loadError}</p>
            )}
            {visiblePosts.length === 0 && (
              !loading && !loadError
                ? <p className="py-8 text-center text-sm text-gray-500" role="status">No articles match your search.</p>
                : null
            )}

            <p className="text-center text-sm text-gray-500" aria-live="polite">
              {!loading && !loadError ? `${filteredPosts.length} ${filteredPosts.length === 1 ? 'article' : 'articles'}` : ''}
            </p>

            {/* Pagination */}
            <div className="flex items-center justify-center gap-2 pt-6">
              <button 
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              
              {Array.from({ length: pageCount }, (_, index) => index + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  aria-current={currentPage === page ? 'page' : undefined}
                  className={`h-8 w-8 rounded-lg text-xs font-bold transition ${
                    currentPage === page
                      ? 'bg-[#8B0000] text-white'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  {page}
                </button>
              ))}

              <button 
                onClick={() => setCurrentPage((prev) => Math.min(prev + 1, pageCount))}
                disabled={currentPage === pageCount}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </section>

          {/* Newsletter Section */}
          <NewsletterBanner />

        </main>
      )}

      {editError && <p role="alert" className="px-5 py-3 text-center text-sm text-red-700">{editError}</p>}
      {(isUploadEditorOpen || editingPost) && (
        <BlogPostEditor
          key={editingPost?.id ?? 'new-article'}
          initialPost={editingPost}
          onClose={() => {
            setIsUploadEditorOpen(false);
            setEditingPost(null);
          }}
          onPublished={(post) => {
            setPosts((current) => editingPost
              ? current.map((existing) => existing.id === post.id ? post : existing)
              : [post, ...current.filter((existing) => existing.id !== post.id)]);
            setSelectedPostDetails((current) => current?.id === post.id ? post : current);
            setIsUploadEditorOpen(false);
            setEditingPost(null);
          }}
        />
      )}
    </div>
  );
};

const BlogPostEditor: React.FC<{
  initialPost?: BlogPost | null;
  onClose: () => void;
  onPublished: (post: BlogPost) => void;
}> = ({ initialPost, onClose, onPublished }) => {
  const editingWordPress = Boolean(initialPost && !isDatabaseBlogPost(initialPost));
  const useSourceEditor = editingWordPress && /<!--\s*wp:/.test(initialPost?.content ?? '');
  const [title, setTitle] = useState(initialPost?.title ?? '');
  const [author, setAuthor] = useState(initialPost?.author ?? 'RoomReview Editorial');
  const [excerpt, setExcerpt] = useState(initialPost?.excerpt ?? '');
  const [content, setContent] = useState(initialPost?.content ?? '');
  const [pdf, setPdf] = useState<File | string | null>(initialPost?.pdfFilename ?? null);
  const [featuredImage, setFeaturedImage] = useState<string | null>(initialPost?.image || null);
  const [featuredImageFileName, setFeaturedImageFileName] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isUploadingFeaturedImage, setIsUploadingFeaturedImage] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCancellingDraft, setIsCancellingDraft] = useState(false);
  const [savedDraft, setSavedDraft] = useState<BlogPost | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);
    const hasText = new DOMParser()
      .parseFromString(content, 'text/html')
      .body.textContent?.trim();
    const hasBody = Boolean(hasText || /<img\b/i.test(content));
    if (!hasBody && !pdf) {
      setFeedback({ kind: 'error', message: 'Add article text, an image or a PDF before saving.' });
      return;
    }
    setIsSubmitting(true);
    try {
      const attachment = pdf instanceof File
        ? await readBlogPdf(pdf)
        : pdf === null && initialPost?.pdfFilename ? null : undefined;
      const input = {
        title, author, excerpt, content: hasBody ? content : '', featuredImage,
        ...(attachment !== undefined ? { pdf: attachment } : {}),
      };
      if (initialPost) {
        const updated = await (editingWordPress
          ? blogService.updateWordPressPost(initialPost.id, { title, excerpt, content })
          : blogService.updatePost(initialPost.id, input));
        onPublished(updated);
        return;
      }
      const post = await blogService.createPost(input);
      setSavedDraft(post);
      setFeedback({
        kind: 'success',
        message: 'Draft saved in the RoomReview database.',
      });
      setTitle('');
      setAuthor('RoomReview Editorial');
      setExcerpt('');
      setContent('');
      setFeaturedImage(null);
      setPdf(null);
    } catch (error) {
      setFeedback({ kind: 'error', message: extractApiError(error) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePublish = async () => {
    if (!savedDraft) return;
    setFeedback(null);
    setIsSubmitting(true);
    try {
      const publishedPost = await blogService.publishPost(savedDraft.id);
      onPublished(publishedPost);
    } catch (error) {
      setFeedback({ kind: 'error', message: extractApiError(error) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelDraft = async () => {
    if (!savedDraft) return;
    if (!window.confirm(`Permanently delete draft "${savedDraft.title}"? This cannot be undone.`)) {
      return;
    }

    setFeedback(null);
    setIsCancellingDraft(true);
    let cancelled = false;
    try {
      await blogService.cancelDraft(savedDraft.id);
      cancelled = true;
    } catch (error) {
      setFeedback({ kind: 'error', message: extractApiError(error) });
    } finally {
      setIsCancellingDraft(false);
    }
    if (cancelled) onClose();
  };

  const handleFeaturedImageUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (!allowedTypes.has(file.type)) {
      setFeedback({
        kind: 'error',
        message: 'Choose a JPEG, PNG, or WebP cover image.',
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({
        kind: 'error',
        message: 'The cover image must be 5 MB or smaller.',
      });
      return;
    }

    setFeedback(null);
    setIsUploadingFeaturedImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') resolve(reader.result);
          else reject(new Error('The cover image could not be read.'));
        };
        reader.onerror = () => reject(new Error('The cover image could not be read.'));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      setFeaturedImage(
        await blogService.uploadFeaturedImage(file.type, base64),
      );
      setFeaturedImageFileName(file.name);
      setFeedback({
        kind: 'success',
        message: `Cover image uploaded: ${file.name}`,
      });
    } catch (error) {
      setFeedback({ kind: 'error', message: extractApiError(error) });
    } finally {
      setIsUploadingFeaturedImage(false);
    }
  };

  const handleDocumentImport = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setFeedback(null);
    setIsImporting(true);
    try {
      if (getBlogDocumentType(file) === 'pdf') {
        if (editingWordPress) throw new Error('PDF attachments are available for RoomReview articles.');
        setPdf(file);
        if (!title.trim()) setTitle(file.name.replace(/\.pdf$/i, '').trim());
        return;
      }
      const importedContent = await extractBlogDocumentContent(file);

      setTitle(file.name.replace(/\.(docx|pdf)$/i, '').trim());
      setExcerpt('');
      setContent(importedContent);
      setFeedback({
        kind: 'success',
        message: 'Document content and images imported. Review it before saving the draft.',
      });
    } catch (error) {
      setFeedback({ kind: 'error', message: extractApiError(error) });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="blog-editor-title"
        className="my-auto max-h-[calc(100vh-2rem)] w-full max-w-6xl overflow-y-auto rounded-2xl bg-white px-4 pb-4 shadow-xl sm:px-6 sm:pb-6"
      >
        <div className="mb-5 flex items-start justify-between gap-4 pt-4 sm:pt-6">
          <div>
            <h2 id="blog-editor-title" className="text-2xl font-extrabold text-[#1A202C]">
              {initialPost ? 'Edit published article' : 'Create blog draft'}
            </h2>
            <p className="mt-1 text-sm text-[#5F6D7A]">
              {initialPost ? 'Saving updates the published article.' : 'The article will be saved as a draft in RoomReview.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close blog editor"
            onClick={onClose}
            className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <label htmlFor="blog-draft-file" className="mb-1 block text-sm font-semibold text-[#1A202C]">
                <span className="inline-flex items-center gap-2">
                  <Upload aria-hidden="true" className="h-4 w-4" />
                  Import a document
                </span>
              </label>
              <input
                id="blog-draft-file"
                type="file"
                accept={editingWordPress ? '.docx' : '.docx,.pdf'}
                onChange={handleDocumentImport}
                disabled={isImporting || isSubmitting || Boolean(savedDraft)}
                className="block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:font-semibold file:text-gray-700"
              />
              <p className="mt-1 text-xs text-[#5F6D7A]">
                {editingWordPress ? 'Import DOCX text and images.' : 'Import editable DOCX text and images, or attach an original PDF.'}
                {' '}Maximum {MAX_BLOG_DOCUMENT_SIZE / 1024 / 1024} MB.
              </p>
              {pdf && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-300 p-2">
                  <p className="break-all text-sm">PDF attachment: {pdf instanceof File ? pdf.name : pdf}</p>
                  <button
                    type="button"
                    onClick={() => setPdf(null)}
                    disabled={Boolean(savedDraft) || isSubmitting || isImporting}
                    className="text-sm font-semibold text-[#8B0000] underline"
                  >
                    Remove PDF
                  </button>
                </div>
              )}
              {isImporting && (
                <p className="mt-2 text-sm text-gray-600" role="status">
                  Importing document content and images...
                </p>
              )}
            </div>

            <div>
              <label htmlFor="blog-draft-title" className="mb-1 block text-sm font-semibold text-[#1A202C]">
                Title
              </label>
              <input
                id="blog-draft-title"
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={
                  isSubmitting || isImporting || isUploadingFeaturedImage
                }
                className="w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-[#8B0000] focus:outline-none focus:ring-1 focus:ring-[#8B0000]"
              />
            </div>

            {!editingWordPress && (
              <div>
                <label htmlFor="blog-draft-author" className="mb-1 block text-sm font-semibold text-[#1A202C]">
                  Author
                </label>
                <input
                  id="blog-draft-author"
                  type="text"
                  required
                  maxLength={120}
                  value={author}
                  onChange={(event) => setAuthor(event.target.value)}
                  disabled={isSubmitting || isImporting}
                  className="w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-[#8B0000] focus:outline-none focus:ring-1 focus:ring-[#8B0000]"
                />
              </div>
            )}

            <div>
              <label htmlFor="blog-draft-excerpt" className="mb-1 block text-sm font-semibold text-[#1A202C]">
                Excerpt
              </label>
              <textarea
                id="blog-draft-excerpt"
                rows={3}
                maxLength={5000}
                value={excerpt}
                onChange={(event) => setExcerpt(event.target.value)}
                disabled={isSubmitting || isImporting}
                className="w-full rounded-xl border border-gray-300 px-4 py-3 text-sm focus:border-[#8B0000] focus:outline-none focus:ring-1 focus:ring-[#8B0000]"
              />
            </div>
          </div>

          {!editingWordPress && (
            <div>
              <label
                htmlFor="blog-featured-image"
                className="mb-1 block text-sm font-semibold text-[#1A202C]"
              >
                Title image
              </label>
              <input
                id="blog-featured-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => void handleFeaturedImageUpload(event)}
                onClick={(event) => {
                  event.currentTarget.value = '';
                }}
                disabled={
                  isSubmitting ||
                  isImporting ||
                  isUploadingFeaturedImage ||
                  Boolean(savedDraft)
                }
                className="block w-full rounded-xl border border-gray-300 px-4 py-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:font-semibold file:text-gray-700"
              />
              <p className="mt-1 text-xs text-[#5F6D7A]">
                Optional · JPEG, PNG, or WebP · max 5 MB · displayed below the title
              </p>
              {featuredImageFileName && (
                <p className="mt-2 text-sm font-medium text-green-800" role="status">
                  Uploaded: {featuredImageFileName}
                </p>
              )}
              {isUploadingFeaturedImage && (
                <p className="mt-2 text-sm text-gray-600" role="status">
                  Uploading title image...
                </p>
              )}
              {(featuredImage || savedDraft?.image) && (
                <img
                  src={featuredImage ?? savedDraft?.image}
                  alt="Title image preview"
                  className="mt-3 h-40 w-full rounded-xl object-cover sm:h-56"
                />
              )}
            </div>
          )}

          <div>
            <label htmlFor="blog-draft-content" className="mb-1 block text-sm font-semibold text-[#1A202C]">
              {useSourceEditor ? 'Article content (WordPress block HTML)' : 'Article content'}
            </label>
            {useSourceEditor ? (
              <textarea
                id="blog-draft-content"
                rows={14}
                value={content}
                onChange={(event) => setContent(event.target.value)}
                disabled={isSubmitting || isImporting}
                className="w-full rounded-xl border border-gray-300 px-4 py-3 font-mono text-sm"
              />
            ) : (
              <BlogContentEditor
                value={content}
                onChange={setContent}
                disabled={isSubmitting || isImporting}
                onError={(message) => setFeedback({ kind: 'error', message })}
              />
            )}
          </div>

          {feedback && (
            <p
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={`text-sm ${feedback.kind === 'error' ? 'text-red-700' : 'text-green-800'}`}
            >
              {feedback.message}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting || isImporting || isCancellingDraft}
              className="rounded-xl border border-gray-300 px-5 py-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
            >
              Close
            </button>
            {savedDraft && (
              <button
                type="button"
                onClick={() => void handleCancelDraft()}
                disabled={
                  isSubmitting ||
                  isImporting ||
                  isUploadingFeaturedImage ||
                  isCancellingDraft
                }
                className="rounded-xl border border-red-200 px-5 py-3 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
              >
                {isCancellingDraft ? 'Cancelling...' : 'Cancel draft'}
              </button>
            )}
            <button
              type="submit"
              disabled={
                isSubmitting ||
                isImporting ||
                isUploadingFeaturedImage ||
                isCancellingDraft ||
                Boolean(savedDraft)
              }
              className="rounded-xl bg-[#8B0000] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#700000] disabled:cursor-wait disabled:opacity-60"
            >
              {isImporting ? 'Importing...' : isSubmitting ? 'Saving...' : initialPost ? 'Save changes' : 'Save draft'}
            </button>
            {savedDraft && (
              <>
                <a
                  href={`/blog/preview/${encodeURIComponent(savedDraft.id)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl border border-[#1A2B3C] px-5 py-3 text-sm font-bold text-[#1A2B3C] transition hover:bg-gray-50"
                >
                  Preview draft
                </a>
                <button
                  type="button"
                  onClick={() => void handlePublish()}
                  disabled={
                    isSubmitting ||
                    isImporting ||
                    isUploadingFeaturedImage ||
                    isCancellingDraft
                  }
                  className="rounded-xl bg-[#1A2B3C] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#263E55] disabled:cursor-wait disabled:opacity-60"
                >
                  {isSubmitting ? 'Publishing...' : 'Publish'}
                </button>
              </>
            )}
          </div>
        </form>
      </section>
    </div>
  );
};

/* Компонент формы подписки на рассылку */
const NewsletterBanner: React.FC = () => {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const handleSubscribe = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);
    setIsSubmitting(true);
    try {
      const response = await newsletterService.subscribe(email);
      trackAnalyticsEvent('newsletter_signup');
      setFeedback({ kind: 'success', message: response.message });
      setEmail('');
    } catch (error) {
      setFeedback({ kind: 'error', message: extractApiError(error) });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative overflow-hidden rounded-3xl bg-[#FAF5F0] p-8 sm:p-10 border border-[#F3E8E2]">
      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2">
        <div className="space-y-4">
          <h3 className="text-2xl font-extrabold text-[#1A202C] leading-tight sm:text-3xl">
            How RoomReview Is Helping UK Renters Make Smarter Choices
          </h3>
          <p className="text-base text-[#5F6D7A] leading-relaxed max-w-[420px]">
            Go beyond the data and understand what living in London is really like. Read expert guides, neighbourhood breakdowns, rental tips, and real tenant experiences to make smarter decisions.
          </p>
          <p className="text-base text-[#5F6D7A] leading-relaxed">
            From hidden red flags to local trends – we help you see what property listings don't show.
          </p>
          <div className="pt-2">
            <button
              type="button"
              aria-expanded={isFormOpen}
              aria-controls="newsletter-signup-form"
              onClick={() => {
                setIsFormOpen((open) => !open);
                setFeedback(null);
              }}
              className="rounded-xl bg-[#8B0000] px-6 py-3 text-sm font-bold uppercase tracking-wider text-white shadow transition hover:bg-[#700000]"
            >
              Subscribe to Our Newsletter
            </button>
          </div>
          {isFormOpen && (
            <form id="newsletter-signup-form" className="space-y-3" onSubmit={handleSubscribe}>
              <label htmlFor="newsletter-email" className="block text-sm font-semibold text-[#1A202C]">
                Email address
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="newsletter-email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={isSubmitting}
                  className="min-w-0 flex-1 rounded-xl border border-[#C8CDD2] bg-white px-4 py-3 text-sm text-[#1A202C] focus:outline-none focus:ring-2 focus:ring-[#8B0000]"
                />
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-[#1A2B3C] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#263E55] disabled:cursor-wait disabled:opacity-60"
                >
                  {isSubmitting ? 'Submitting...' : 'Sign up'}
                </button>
              </div>
              <p className="text-xs text-[#5F6D7A]">
                Confirm your email to receive new article updates. Unsubscribe at any time.
              </p>
              {feedback && (
                <p
                  role={feedback.kind === 'error' ? 'alert' : 'status'}
                  className={`text-sm ${feedback.kind === 'error' ? 'text-red-700' : 'text-green-800'}`}
                >
                  {feedback.message}
                </p>
              )}
            </form>
          )}
        </div>

        <div className="overflow-hidden rounded-2xl shadow-md">
          <img 
            src="https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=800&auto=format&fit=crop&q=80" 
            alt="Modern UK Apartment Block" 
            className="h-[260px] w-full object-cover"
          />
        </div>
      </div>
    </div>
  );
};

export default BlogPlatform;
