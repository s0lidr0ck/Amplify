import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "@convex/api";
import type { Id } from "@convex/dataModel";
import { useState } from "react";

import { errorText } from "../lib/errorText";
import { sermonFile } from "../lib/sermonFile";

/**
 * Sending it out.
 *
 * Two ways, one list. Where the church has connected the account, Amplify
 * posts it and records what came back. Where it hasn't, somebody posts it by
 * hand and ticks it off — and that tick stays whether or not anything is
 * connected, because the question a media team cannot answer on a Tuesday is
 * "did anybody put the reel up?", and the usual answer is a group chat.
 *
 * What can go where is decided on the server, not here. It used to be a list
 * of required pieces in this file and a second list in the backend, and the
 * moment those two disagree the button lies about what it is going to post.
 */

/** What each row is, in a sentence, when there is nothing more urgent to say. */
const NOTES: Record<string, string> = {
  youtube: "The full sermon, with its title and description.",
  facebook: "The short written version, with a link to the blog post.",
  facebook_reel: "The clip, as a Facebook reel.",
  youtube_short: "The clip, as a YouTube Short.",
  instagram: "The clip, as a reel.",
  tiktok: "The clip.",
  blog: "The long-form write-up, for your website.",
};

/**
 * A sensible first offer for "go public at…".
 *
 * Tomorrow morning rather than now: a time already past makes YouTube
 * publish immediately, which is the opposite of scheduling, and an empty
 * box makes somebody do date arithmetic before they can press anything.
 */
function defaultPublishAt(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  // datetime-local wants local wall-clock with no zone, so the timezone
  // offset has to come off before slicing.
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function Publish({ projectId }: { projectId: Id<"amplifyProjects"> }) {
  const rows = useQuery(api.amplifyPublish.readiness, { projectId });
  const publications = useQuery(api.amplifyPublish.list, { projectId });
  const transcript = useQuery(api.amplifyTranscripts.summary, { projectId });
  const assets = useQuery(api.amplifyMedia.listAssets, { projectId });

  const mark = useMutation(api.amplifyPublish.mark);
  const send = useMutation(api.amplifyPublish.send);
  const playbackUrl = useAction(api.amplifyMedia.playbackUrl);

  const retryFinish = useAction(api.amplifyYouTube.retryFinish);
  const [busy, setBusy] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Null means unlisted; a datetime-local string means schedule it. One
  // piece of state rather than two, because the two are mutually exclusive
  // and separate fields would let the screen ask for "unlisted at 9am",
  // which YouTube refuses.
  const [when, setWhen] = useState<string | null>(null);
  // Which caption was last copied, so the button can say so. Keyed rather
  // than a boolean: a sermon has a dozen captions and "Copied" appearing on
  // all of them at once says nothing about which one is on the clipboard.
  const [copiedCaption, setCopiedCaption] = useState<string | null>(null);
  const copyCaption = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedCaption(id);
    window.setTimeout(
      () => setCopiedCaption((c) => (c === id ? null : c)),
      2000,
    );
  };
  const shareToken = useQuery(api.amplifyShare.linkFor, { projectId });
  const createLink = useMutation(api.amplifyShare.createLink);
  const revokeLink = useMutation(api.amplifyShare.revoke);
  const [copied, setCopied] = useState(false);

  if (!rows || publications === undefined || !assets) return null;

  // Keyed by destination AND reel: Instagram can hold several rows for one
  // sermon now, and keying on destination alone made the last reel's status
  // stand for all of them.
  const key = (target: string, subjectId: string | null) =>
    `${target}::${subjectId ?? ""}`;

  // One row per reel per platform comes back from the server. A person
  // thinks in reels, so they are gathered back up here — the server stays
  // the one place that decides what can go where, which is the rule that
  // stops the button lying about what it will post.
  const sermonRows = rows.filter((r) => r.subjectId === null);
  const reelOrder: string[] = [];
  const byReel = new Map<string, typeof rows>();
  for (const row of rows) {
    if (row.subjectId === null) continue;
    if (!byReel.has(row.subjectId)) {
      byReel.set(row.subjectId, []);
      reelOrder.push(row.subjectId);
    }
    byReel.get(row.subjectId)!.push(row);
  }
  const done = new Map(
    publications.map((p) => [key(p.target, p.subjectId), p]),
  );
  const out = publications.filter((p) => p.status === "posted").length;
  const approved = transcript?.approved ?? false;

  // The file a row sends. For the full sermon that is "the sermon", which
  // is a master or an upload used as it arrived — not sermon_master by
  // name, which hid the link on every sermon that was uploaded already cut.
  const fileOf = (kind: string) =>
    kind === "sermon_master"
      ? sermonFile(assets.filter((a) => a.status === "ready"))
      : (assets.find((a) => a.kind === kind && a.status === "ready") ?? null);

  const openFile = async (kind: string) => {
    const asset = fileOf(kind);
    if (!asset) return;
    setBusy(kind);
    try {
      const url = await playbackUrl({ assetId: asset._id });
      window.open(url, "_blank", "noopener");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card grid gap-3 p-5">
      {/* The stage rail above already says "2 of 15 out", so repeating it
          here was the same number twice on one screen with nothing between
          them. The sermon and the reels each carry their own heading. */}

      {/* The one gate that is about the church's name rather than about
          convenience, so it is stated once at the top rather than repeated
          on every row. */}
      {!approved && (
        <p className="text-[0.8125rem] text-muted">
          The transcript hasn&rsquo;t been approved yet. Everything below was
          written from it.
        </p>
      )}

      {/* Before any of it goes out, the person who preached it usually wants
          to read it — and he has no login. Without this the review happens
          by pasting six things into a text message, which is how the wrong
          version gets approved. */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl bg-surface-strong px-3.5 py-2.5">
        <span className="text-[0.8125rem] text-muted">
          {shareToken
            ? "Anyone with the link can read the writing. Nothing else."
            : "Send it to the pastor to check first — no login needed."}
        </span>
        {shareToken ? (
          <div className="ml-auto flex items-center gap-2.5">
            <button
              onClick={() => {
                void navigator.clipboard.writeText(
                  `${window.location.origin}/share/${shareToken}`,
                );
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2000);
              }}
              className="rounded-lg bg-ink px-3 py-1.5 text-2xs font-medium text-white hover:bg-ink/85"
            >
              {copied ? "Copied" : "Copy the link"}
            </button>
            <button
              onClick={() => void revokeLink({ projectId })}
              className="text-2xs text-muted underline hover:text-ink"
            >
              Turn it off
            </button>
          </div>
        ) : (
          <button
            onClick={() => void createLink({ projectId })}
            className="ml-auto rounded-lg bg-ink px-3 py-1.5 text-2xs font-medium text-white hover:bg-ink/85"
          >
            Make a link
          </button>
        )}
      </div>

      {error && <p className="text-[0.8125rem] text-danger">{error}</p>}

      {/* The sermon itself, then the reels.

          Grouped by reel rather than by platform, because a reel is the
          unit somebody works in: one clip, edited once, posted to three
          places. Listed by platform it became four reels × three platforms
          = twelve rows, the same reel scattered across three sections and
          the same blocking reason printed three times. */}
      {/* The sermon's own heading. The comment above has claimed since the
          day it was written that both halves carry one, and only the reels
          ever did — so the first three rows sat under nothing and read as
          loose platforms belonging to no particular thing. They are the
          sermon: the full video, the written post, the blog. */}
      <div className="-mx-5 border-t border-border">
        <p className="section-label px-5 pb-1 pt-4">
          The sermon{" "}
          <span className="font-normal text-faint">
            ({sermonRows.length})
          </span>
        </p>
      </div>
      <ul className="-mx-5 -mt-3">
        {sermonRows.map((row) => {
          const record = done.get(key(row.destination, row.subjectId));
          const sending = record?.status === "sending";
          const posted = record?.status === "posted";
          const failed = record?.status === "failed";
          const file =
            row.destination === "youtube"
              ? "sermon_master"
              : row.destination === "instagram" || row.destination === "tiktok"
                ? "clip"
                : null;

          return (
            <li
              key={key(row.destination, row.subjectId)}
              className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border px-5 py-3.5 last:border-0"
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem] font-semibold text-ink">
                  {row.label}
                  {/* Which reel. Four Instagram rows that all say
                      "Instagram" are four rows nobody can act on. */}
                  {row.subjectLabel && (
                    <span className="min-w-0 truncate text-[0.8125rem] font-normal text-muted">
                      {row.subjectLabel}
                    </span>
                  )}
                  {/* Which video is going: the editor's finished reel, or
                      Amplify's raw cut. Two different files under the same
                      caption, and only one of them is the one anybody
                      meant to post. */}
                  {row.usingReel && !posted && (
                    <span className="rounded-md bg-ok-soft px-2 py-0.5 text-2xs font-medium text-ok">
                      your reel
                    </span>
                  )}
                  {posted && record.automatic && (
                    <span className="rounded-md bg-ok-soft px-2 py-0.5 text-2xs font-medium text-ok">
                      posted by Amplify
                    </span>
                  )}
                  {sending && (
                    // The only rose on this card, and only while something is
                    // genuinely in flight.
                    <span className="rounded-md bg-brand-soft px-2 py-0.5 text-2xs font-medium text-brand-strong">
                      sending
                    </span>
                  )}
                </p>
                <p className="text-[0.8125rem] text-muted">
                  {failed
                    ? // The platform's own words. "Publishing failed" sends
                      // somebody to the wrong place.
                      (record.error ?? "That didn't go through.")
                    : posted
                      ? record.publishedAt
                        ? `Posted ${new Date(record.publishedAt).toLocaleDateString()}`
                        : "Posted"
                      : sending
                        ? "Amplify is uploading it now."
                        : (row.reason ?? NOTES[row.destination] ?? "")}
                </p>
                {/* The words that will go out, in the platform's own
                    wording — Amplify writes a different caption for each
                    one, and the only honest way to show that is to show
                    them. Read before pressing, not discovered in the feed. */}
                {row.caption && !posted && !sending && (
                  <details className="mt-1">
                    {/* Folded away rather than absent. Six reel rows with
                        six captions open is a wall nobody reads, and a
                        caption nobody reads is the same as no caption. */}
                    <summary className="cursor-pointer list-none text-2xs text-muted underline hover:text-ink">
                      See the caption
                    </summary>
                    <div className="mt-1.5 grid gap-1">
                      <button
                        onClick={() =>
                          copyCaption(row.destination, row.caption!)
                        }
                        className="justify-self-start text-2xs text-muted underline hover:text-ink"
                      >
                        {copiedCaption === row.destination ? "Copied" : "Copy"}
                      </button>
                      <p className="whitespace-pre-wrap rounded-lg border border-border bg-surface px-3 py-2 text-[0.8125rem] leading-relaxed text-ink">
                        {row.caption}
                      </p>
                      {row.tags.length > 0 && (
                        <div className="flex items-baseline gap-2">
                          <p className="min-w-0 flex-1 truncate text-2xs text-muted">
                            {row.tags.join(", ")}
                          </p>
                          <button
                            onClick={() =>
                              copyCaption(
                                `${row.destination}-tags`,
                                row.tags.join(", "),
                              )
                            }
                            className="text-2xs text-muted underline hover:text-ink"
                          >
                            {copiedCaption === `${row.destination}-tags`
                              ? "Copied"
                              : "Copy tags"}
                          </button>
                        </div>
                      )}
                    </div>
                  </details>
                )}
                {/* Not a refusal — said before the press because fixing it
                    afterwards means the same sermon on the channel twice. */}
                {row.warning && !posted && !sending && (
                  <p className="text-[0.8125rem] text-warn">{row.warning}</p>
                )}
                {/* Went out, but not whole — a tag that would not create, a
                    thumbnail the platform refused. Said here because the
                    alternative is a post missing something with nothing
                    anywhere to say what or why. */}
                {posted && record.note && (
                  <p className="text-[0.8125rem] text-warn">
                    {record.note}
                    {/* The upload is the expensive, irreversible half. The
                        thumbnail and the visibility are two small calls that
                        can fail on their own, and without this the only way
                        to act on the note would be to send the sermon again
                        — putting a second copy on the channel. */}
                    {row.destination === "youtube" && (
                      <>
                        {" "}
                        <button
                          disabled={finishing}
                          onClick={async () => {
                            setFinishing(true);
                            setError(null);
                            try {
                              await retryFinish({ projectId });
                            } catch (e) {
                              setError(errorText(e, "Couldn't finish that"));
                            } finally {
                              setFinishing(false);
                            }
                          }}
                          className="underline hover:text-ink disabled:opacity-40"
                        >
                          {finishing ? "Trying…" : "Try that part again"}
                        </button>
                      </>
                    )}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {posted && record.externalUrl && (
                  <a
                    href={record.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-2xs text-muted underline hover:text-ink"
                  >
                    See it
                  </a>
                )}
                {file && fileOf(file) && (
                  <button
                    disabled={busy === file}
                    onClick={() => void openFile(file)}
                    className="text-2xs text-muted underline hover:text-ink disabled:opacity-40"
                  >
                    {busy === file ? "Opening…" : "Open the file"}
                  </button>
                )}

                {/* Posting for you is the better answer where it is
                    available, so it gets the solid button; the manual tick
                    stays beside it, quiet, for everywhere it isn't. */}
                {/* Unlisted or scheduled, and never both — publishAt only
                    works on a private video, so YouTube itself refuses the
                    combination. Offering it as one choice keeps the browser
                    from asking for something the API will reject. */}
                {row.destination === "youtube" && row.canPost && !posted && !sending && (
                  <>
                    <select
                      value={when === null ? "unlisted" : "scheduled"}
                      onChange={(e) =>
                        setWhen(
                          e.target.value === "unlisted"
                            ? null
                            : // Next Sunday morning is a guess, but a guess
                              // in the right shape beats an empty field.
                              defaultPublishAt(),
                        )
                      }
                      className="rounded-lg border border-border bg-surface px-2 py-1 text-2xs text-ink"
                    >
                      <option value="unlisted">Unlisted</option>
                      <option value="scheduled">Go public at…</option>
                    </select>
                    {when !== null && (
                      <input
                        type="datetime-local"
                        value={when}
                        onChange={(e) => setWhen(e.target.value)}
                        className="rounded-lg border border-border bg-surface px-2 py-1 text-2xs text-ink"
                      />
                    )}
                  </>
                )}

                {row.canPost && !posted && !sending && (
                  <button
                    disabled={busy === row.destination}
                    onClick={async () => {
                      setBusy(row.destination);
                      setError(null);
                      try {
                        await send({
                          projectId,
                          destination: row.destination,
                          subjectId: row.subjectId ?? undefined,
                          ...(row.destination === "youtube" && when !== null
                            ? {
                                visibility: "scheduled",
                                // Read as church-local, which is what
                                // somebody typing into the box means.
                                publishAt: new Date(when).getTime(),
                              }
                            : {}),
                        });
                      } catch (e) {
                        setError(errorText(e, "Couldn't send that"));
                      } finally {
                        setBusy(null);
                      }
                    }}
                    className="rounded-lg bg-ink px-3 py-1.5 text-2xs font-medium text-white transition-colors hover:bg-ink/85 disabled:opacity-40"
                  >
                    {busy === row.destination
                      ? "Sending…"
                      : failed
                        ? "Try again"
                        : "Post it"}
                  </button>
                )}

                {!sending && (
                  <button
                    onClick={() =>
                      void mark({
                        projectId,
                        target: row.destination,
                        posted: !posted,
                        subjectId: row.subjectId ?? undefined,
                      })
                    }
                    className={`rounded-lg px-3 py-1.5 text-2xs font-medium transition-colors ${
                      posted
                        ? "bg-ok-soft text-ok hover:bg-surface-strong"
                        : row.canPost
                          ? "border border-border bg-surface text-muted hover:border-border-strong hover:text-ink"
                          : "bg-ink text-white hover:bg-ink/85"
                    }`}
                  >
                    {posted ? "Posted" : "Mark as posted"}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {reelOrder.length > 0 && (
        <div className="-mx-5 -mb-5 grid gap-0 border-t border-border">
          <p className="section-label px-5 pb-1 pt-4">
            Reels{" "}
            <span className="font-normal text-faint">({reelOrder.length})</span>
          </p>
          {reelOrder.map((subjectId) => {
            const group = byReel.get(subjectId)!;
            const first = group[0];

            // Said once. The reason a reel cannot go is almost always about
            // its file, which is the same fact for all three platforms —
            // printed per row it was the same sentence three times, and the
            // repetition read as three separate problems.
            const reasons = group
              .filter((r) => !done.get(key(r.destination, subjectId)))
              .map((r) => r.reason)
              .filter(Boolean);
            const shared =
              reasons.length > 0 && reasons.every((r) => r === reasons[0])
                ? reasons[0]
                : null;

            return (
              <div
                key={subjectId}
                className="grid gap-2 border-b border-border px-5 py-3.5 last:border-0"
              >
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  {/* The hook is how you tell four reels apart. */}
                  <p className="min-w-0 flex-1 text-[0.9375rem] font-semibold leading-snug text-ink">
                    {first.subjectLabel || "Untitled reel"}
                  </p>
                  {first.usingReel && (
                    <span className="rounded-md bg-ok-soft px-2 py-0.5 text-2xs font-medium text-ok">
                      your reel
                    </span>
                  )}
                </div>

                {shared && <p className="text-[0.8125rem] text-warn">{shared}</p>}

                {/* What the platform said when it refused. Grouping the
                    rows lost this at first — a reel that failed showed a
                    "try again" button and nothing about why, which is the
                    one thing you need before pressing it again. */}
                {group.map((row) => {
                  const record = done.get(key(row.destination, subjectId));
                  if (record?.status !== "failed") return null;
                  return (
                    <p
                      key={`${row.destination}-why`}
                      className="text-[0.8125rem] text-danger"
                    >
                      <span className="font-medium">{row.label}:</span>{" "}
                      {record.error ?? "That didn't go through."}
                    </p>
                  );
                })}

                <div className="flex flex-wrap items-center gap-2">
                  {group.map((row) => {
                    const record = done.get(key(row.destination, subjectId));
                    const posted = record?.status === "posted";
                    const sending = record?.status === "sending";
                    const failed = record?.status === "failed";
                    const id = `${row.destination}::${subjectId}`;

                    return (
                      <button
                        key={row.destination}
                        disabled={
                          busy === id || sending || (!row.canPost && !posted)
                        }
                        title={posted ? undefined : (row.reason ?? undefined)}
                        onClick={async () => {
                          // A posted reel toggles back to not-posted, which
                          // is the only way to correct a mistaken tick.
                          if (posted) {
                            void mark({
                              projectId,
                              target: row.destination,
                              posted: false,
                              subjectId,
                            });
                            return;
                          }
                          setBusy(id);
                          setError(null);
                          try {
                            await send({
                              projectId,
                              destination: row.destination,
                              subjectId,
                            });
                          } catch (e) {
                            setError(errorText(e, "Couldn't send that"));
                          } finally {
                            setBusy(null);
                          }
                        }}
                        className={`rounded-lg px-3 py-1.5 text-2xs font-medium transition-colors disabled:opacity-40 ${
                          posted
                            ? "bg-ok-soft text-ok hover:bg-surface-strong"
                            : row.canPost
                              ? "bg-ink text-white hover:bg-ink/85"
                              : "border border-border bg-surface text-faint"
                        }`}
                      >
                        {busy === id || sending
                          ? `${row.label}…`
                          : posted
                            ? `${row.label} ✓`
                            : failed
                              ? `${row.label} — try again`
                              : row.label}
                      </button>
                    );
                  })}

                  {/* Posting by hand still has to be tickable, for a reel
                      that went up from somebody's phone. */}
                  <button
                    onClick={() => {
                      for (const row of group) {
                        if (!done.get(key(row.destination, subjectId))) {
                          void mark({
                            projectId,
                            target: row.destination,
                            posted: true,
                            subjectId,
                          });
                        }
                      }
                    }}
                    className="text-2xs text-muted underline hover:text-ink"
                  >
                    Mark all posted
                  </button>
                </div>

                {group.some((r) => r.caption) && (
                  <details>
                    <summary className="cursor-pointer list-none text-2xs text-muted underline hover:text-ink">
                      See the captions
                    </summary>
                    <div className="mt-1.5 grid gap-2">
                      {group
                        .filter((r) => r.caption)
                        .map((r) => {
                          const id = `${r.destination}::${subjectId}`;
                          return (
                            <div key={r.destination} className="grid gap-1">
                              <div className="flex items-baseline gap-2">
                                <p className="text-2xs font-medium text-muted">
                                  {r.label}
                                </p>
                                {/* TikTok's own editor cannot be handed a
                                    caption — an inbox upload carries no
                                    post_info — so the words have to travel
                                    by clipboard. One tap, not a select-all
                                    across a wrapped paragraph. */}
                                <button
                                  onClick={() => copyCaption(id, r.caption!)}
                                  className="text-2xs text-muted underline hover:text-ink"
                                >
                                  {copiedCaption === id ? "Copied" : "Copy"}
                                </button>
                              </div>
                              <p className="whitespace-pre-wrap rounded-lg border border-border bg-surface px-3 py-2 text-[0.8125rem] leading-relaxed text-ink">
                                {r.caption}
                              </p>
                              {r.tags.length > 0 && (
                                <div className="flex items-baseline gap-2">
                                  <p className="min-w-0 flex-1 truncate text-2xs text-muted">
                                    {r.tags.join(", ")}
                                  </p>
                                  {/* Comma-separated, which is the shape
                                      YouTube's own tag box takes. */}
                                  <button
                                    onClick={() =>
                                      copyCaption(
                                        `${id}-tags`,
                                        r.tags.join(", "),
                                      )
                                    }
                                    className="text-2xs text-muted underline hover:text-ink"
                                  >
                                    {copiedCaption === `${id}-tags`
                                      ? "Copied"
                                      : "Copy tags"}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </details>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
