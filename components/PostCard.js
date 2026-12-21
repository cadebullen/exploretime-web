"use client";

import { useState } from "react";
import Link from "next/link";
import Avatar from "@/components/Avatar";
import { useAuth } from "@/components/AuthProvider";
import { POST_TAGS, displayName, timeAgo, setLike, addComment, deleteComment, deletePost, reportPost, REPORT_REASONS, friendlyError } from "@/lib/social";
import { btnInk, btnOutline, card, input } from "@/lib/ui";

const tripLength = (t) => Math.round((new Date(t.end_date) - new Date(t.start_date)) / 86400000) + 1;
const profileHref = (p) => (p?.username ? `/u/${p.username}` : null);

function Who({ profile, children }) {
  const href = profileHref(profile);
  return href ? (
    <Link href={href} className="font-bold text-link">
      {children ?? displayName(profile)}
    </Link>
  ) : (
    <strong>{children ?? displayName(profile)}</strong>
  );
}

// "Report" on someone else's post: a reason and optional details, sent for
// review. The post stays up until someone looks at it.
function ReportDialog({ postId, onClose }) {
  const { supabase, user } = useAuth();
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [state, setState] = useState({ busy: false, done: false, error: null });
  const send = async (e) => {
    e.preventDefault();
    if (!reason) return setState({ ...state, error: "Pick a reason." });
    setState({ busy: true, done: false, error: null });
    try {
      await reportPost(supabase, user.id, postId, reason, details);
      setState({ busy: false, done: true, error: null });
    } catch (err) {
      setState({ busy: false, done: false, error: friendlyError(err) });
    }
  };
  return (
    <div role="dialog" aria-modal="true" aria-labelledby={`rep-${postId}`} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-md border border-line bg-surface p-5 text-ink shadow-pop sm:p-6" onClick={(e) => e.stopPropagation()}>
        <h2 id={`rep-${postId}`} className="text-xl font-bold">Report this post</h2>
        {state.done ? (
          <>
            <p className="mt-3" role="status">Thanks. We&apos;ll take a look. The person who posted it won&apos;t know it was you.</p>
            <button type="button" onClick={onClose} className={`${btnInk} mt-5`}>Done</button>
          </>
        ) : (
          <form onSubmit={send} className="mt-3 space-y-3">
            <fieldset>
              <legend className="text-sm font-semibold">What&apos;s wrong with it?</legend>
              <div className="mt-2 space-y-1.5">
                {REPORT_REASONS.map(([value, text]) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-line px-3">
                    <input type="radio" name={`reason-${postId}`} value={value} checked={reason === value} onChange={() => setReason(value)} className="h-5 w-5 accent-[var(--lagoon)]" />
                    {text}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              Anything else? (optional)
              <textarea rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} className={`${input} font-normal`} />
            </label>
            {state.error && <p role="alert" className="font-semibold text-danger">{state.error}</p>}
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={state.busy} className="min-h-11 rounded-full bg-danger px-5 font-bold text-white disabled:opacity-60">
                {state.busy ? "Sending…" : "Send report"}
              </button>
              <button type="button" onClick={onClose} className={btnOutline}>Cancel</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// One post in the community feed: who and when, the text, a linked trip,
// likes and comments. Signed-out visitors can read but not react.
export default function PostCard({ post, onDeleted }) {
  const { supabase, user } = useAuth();
  const [likes, setLikes] = useState(post.likes ?? []);
  const [comments, setComments] = useState(post.comments ?? []);
  const [showComments, setShowComments] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState(null);
  const liked = user && likes.includes(user.id);
  const kind = POST_TAGS.find(([id]) => post.tags?.includes(id))?.[1];

  const toggleLike = async () => {
    if (!user) return;
    const next = !liked;
    setLikes((l) => (next ? [...l, user.id] : l.filter((id) => id !== user.id)));
    try {
      await setLike(supabase, user.id, post.id, next);
    } catch {
      setLikes(post.likes ?? []);
    }
  };

  const comment = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setError(null);
    try {
      const c = await addComment(supabase, user.id, post.id, text);
      setComments((list) => [...list, { ...c, author: { id: user.id, display_name: "You" } }]);
      setText("");
    } catch {
      setError("Couldn't post that comment. Try again.");
    }
  };

  return (
    <article className={card}>
      <div className="flex items-center gap-3">
        <Avatar profile={post.author} size={44} />
        <p className="min-w-0">
          <Who profile={post.author} /> {post.trip ? "shared a trip" : kind ? `posted about ${kind.toLowerCase()}` : "posted"}
          {post.destination ? ` in ${post.destination.split(",")[0]}` : ""}
          <span className="block text-sm text-ink-muted">{timeAgo(post.created_at)}</span>
        </p>
        {user?.id === post.author_id && (
          <button
            type="button"
            onClick={async () => {
              await deletePost(supabase, post.id);
              onDeleted?.(post.id);
            }}
            className="ml-auto text-sm font-semibold text-danger underline"
          >
            Delete
          </button>
        )}
        {user && user.id !== post.author_id && (
          <button type="button" onClick={() => setReporting(true)} className="ml-auto min-h-11 text-sm font-semibold text-ink-muted underline hover:text-danger">
            Report
          </button>
        )}
      </div>
      {reporting && <ReportDialog postId={post.id} onClose={() => setReporting(false)} />}

      {post.trip && (
        <Link href={`/community/trip/${post.trip.id}`} className="mt-4 block rounded-md bg-lagoon p-5 text-[#F1F4F2] no-underline hover:opacity-95">
          <p className="text-sm">
            {tripLength(post.trip)} day{tripLength(post.trip) === 1 ? "" : "s"},{" "}
            {new Date(`${post.trip.start_date}T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" })}
          </p>
          <p className="mt-2 font-display text-[clamp(36px,5.5vw,48px)] font-black uppercase leading-[0.9]">{post.trip.destination.split(",")[0]}</p>
          <p className="mt-2 font-semibold">See the plan and ratings</p>
        </Link>
      )}

      <p className="mt-4 whitespace-pre-line leading-relaxed">{post.body}</p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {user ? (
          <button type="button" aria-pressed={!!liked} onClick={toggleLike} className={liked ? btnInk : btnOutline}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
            {liked ? "Liked" : "Like"}
          </button>
        ) : null}
        <span className="text-sm text-ink-muted">
          {likes.length} like{likes.length === 1 ? "" : "s"}
        </span>
        <button type="button" onClick={() => setShowComments((s) => !s)} aria-expanded={showComments} className="min-h-11 font-semibold text-link">
          {comments.length ? `${comments.length} comment${comments.length === 1 ? "" : "s"}` : "Comment"}
        </button>
      </div>

      {showComments && (
        <div className="mt-3 border-t border-line pt-3">
          {comments.length > 0 && (
            <ul className="space-y-3">
              {comments.map((c) => (
                <li key={c.id} className="flex items-start gap-2.5">
                  <Avatar profile={c.author} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <Who profile={c.author} /> <span className="text-ink-muted">{timeAgo(c.created_at)}</span>
                    </p>
                    <p className="leading-relaxed">{c.body}</p>
                  </div>
                  {user?.id === c.author_id && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteComment(supabase, c.id);
                        setComments((list) => list.filter((x) => x.id !== c.id));
                      }}
                      className="text-sm font-semibold text-danger underline"
                    >
                      Delete
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {user ? (
            <form onSubmit={comment} className="mt-3 flex gap-2">
              <input aria-label="Write a comment" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Write a comment" className={input} />
              <button type="submit" className={btnInk}>Post</button>
            </form>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">
              <Link href="/login?next=/community" className="font-semibold text-link">Log in</Link> to comment.
            </p>
          )}
          {error && <p role="alert" className="mt-2 text-sm font-semibold text-danger">{error}</p>}
        </div>
      )}
    </article>
  );
}
