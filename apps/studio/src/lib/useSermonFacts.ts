import { useQuery } from "convex/react";
import { api } from "@convex/api";
import type { Id } from "@convex/dataModel";

import { readStages, type SermonFacts, type StageReading, type StageSlug } from "./stages";
import { isStuckUntrimmed, sermonFile } from "./sermonFile";
import { timelineAsset } from "./timeline";

/**
 * Everything the rail needs to know about a sermon, in one read.
 *
 * Gathered at the layout rather than in each room, because the rail is on
 * screen in every room and has to be right in all of them. A room that
 * computed its own state would be the one place the rail disagreed with the
 * page underneath it.
 *
 * These are all live subscriptions the rooms subscribe to anyway; Convex
 * dedupes identical queries, so asking here costs nothing extra.
 */

/** The written pieces, which is what "3 of 5" counts.
 *
 * Thumbnail concepts left, deliberately. They are pictures, not prose, and
 * counting them here made "all written" true of a sermon with no cover —
 * the one thing the website refuses to publish without. They live in
 * Visuals now and are counted there.
 */
const WRITING_KINDS = [
  "metadata",
  "blog_post",
  "study_guide",
  "youtube_packaging",
  "facebook_post",
];

export function useSermonFacts(projectId: Id<"amplifyProjects">) {
  const assets = useQuery(api.amplifyMedia.listAssets, { projectId });
  const transcript = useQuery(api.amplifyTranscripts.summary, { projectId });
  const notes = useQuery(api.amplifyNotes.summary, { projectId });
  const drafts = useQuery(api.amplifyDrafts.list, { projectId });
  const publications = useQuery(api.amplifyPublish.list, { projectId });
  const readiness = useQuery(api.amplifyPublish.readiness, { projectId });
  const clips = useQuery(api.amplifyClips.list, { projectId });
  const jobs = useQuery(api.amplifyWorker.listJobs, { projectId });

  const loading =
    !assets ||
    transcript === undefined ||
    notes === undefined ||
    !drafts ||
    !publications ||
    !readiness ||
    !clips ||
    !jobs;

  const source = assets?.find((a) => a.kind === "source_video") ?? null;
  const master = assets?.find((a) => a.kind === "sermon_master") ?? null;
  // The sermon, however it got here: the master if one was cut, otherwise
  // an upload somebody has said is already just the sermon. Everything that
  // used to ask "is there a master?" meaning "is there a sermon?" asks this.
  const sermon = sermonFile(assets ?? []);
  const usedAsIs = Boolean(sermon) && sermon?.kind === "source_video";
  // The file this sermon's timestamps count into — the one the transcript
  // was read from, which is the master on a sermon that was trimmed here and
  // the recording itself on one that arrived already cut.
  const timeline = timelineAsset(assets ?? [], transcript?.assetId ?? null);

  const ready = (kind: string) =>
    (drafts ?? []).some((d) => d.kind === kind && d.status === "ready");

  const facts: SermonFacts = {
    visualsReady: ready("thumbnail_concepts"),
    hasCover: (assets ?? []).some(
      (a) => a.kind === "sermon_thumbnail" && a.isCover && a.status === "ready",
    ),
    hasSource: Boolean(source),
    hasMaster: Boolean(master),
    usedAsIs,
    transcriptWords: transcript ? transcript.wordCount : null,
    transcriptApproved: transcript?.approved ?? false,
    hasNotes: Boolean(notes),
    writingReady: WRITING_KINDS.filter(ready).length,
    writingTotal: WRITING_KINDS.length,
    writingFailed: (drafts ?? []).some(
      (d) => WRITING_KINDS.includes(d.kind) && d.status === "failed",
    ),
    clipsFound: (clips ?? []).length,
    clipsCut: (clips ?? []).filter((c) => c.exportedAssetId).length,
    reels: (drafts ?? []).filter(
      (d) => d.kind === "reel" && d.status === "ready",
    ).length,
    publishedCount: (publications ?? []).filter((p) => p.status === "posted")
      .length,
    publishTotal: (readiness ?? []).length || 5,
    publishFailed: (publications ?? []).some((p) => p.status === "failed"),
    // Only what is happening right now. A finished job is history and the
    // rail is not a log.
    running: new Set(
      (jobs ?? [])
        .filter((j) => j.status === "running" || j.status === "queued")
        .map((j) => j.jobType),
    ),
  };

  return {
    loading,
    facts,
    readings: readStages(facts),
    assets: assets ?? [],
    source,
    master,
    sermon,
    usedAsIs,
    // Worked on, never trimmed, never marked: the sermons that sat amber on
    // Source from before an upload could be called the sermon. Offered the
    // question loudly; never answered for them.
    stuckUntrimmed: isStuckUntrimmed({
      hasSource: Boolean(source),
      hasSermon: Boolean(sermon),
      hasTranscript: transcript !== null && transcript !== undefined,
      clipsFound: (clips ?? []).length,
      trimming: facts.running.has("trim"),
    }),
    timeline,
    hasTranscript: transcript !== null && transcript !== undefined,
    notes: notes ?? null,
  };
}
