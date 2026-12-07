/**
 * Which file is the sermon.
 *
 * It used to be "the sermon_master", asked separately by the rail, the
 * transcript page, the publish page and the Source room. That is the right
 * answer for a service recording, where the sermon had to be cut out and the
 * master is what the cut made.
 *
 * It is the wrong answer for a recording uploaded already cut. There is
 * nothing to trim, no master is ever made, and each of those places decided
 * on its own that the sermon had no sermon — the rail stayed amber, the
 * transcript button offered to read "the whole service", YouTube asked for a
 * trim. So the question is asked here, once: the master if one was cut,
 * otherwise the upload somebody has said is already just the sermon.
 *
 * An upload nobody has said that about is NOT the sermon. It may be the
 * whole service, and only the person who uploaded it knows.
 *
 * The backend keeps the same rule in convex/lib/amplifySermonFile.ts. Two
 * copies because they run in two places, and small enough to keep in step.
 */

type Asset = {
  _id: string;
  kind: string;
  /** Absent on a backend that predates the flag; that reads as "no". */
  usedAsSermon?: boolean;
};

export function sermonFile<T extends Asset>(assets: T[]): T | null {
  return (
    assets.find((a) => a.kind === "sermon_master") ??
    assets.find((a) => a.kind === "source_video" && a.usedAsSermon === true) ??
    null
  );
}

/**
 * A sermon that was worked on without ever being trimmed or marked.
 *
 * Every sermon uploaded already cut before "use it as is" existed is in this
 * state: transcribed, often written up and clipped, and still told to go and
 * trim. Nothing fixes them automatically — whether a file is the sermon or
 * the service is not ours to guess — so this is how the Source room knows to
 * put the question where it cannot be missed.
 *
 * A fresh upload is not this. It simply has not been trimmed yet, and the
 * trim is the likelier next step.
 */
export function isStuckUntrimmed(s: {
  hasSource: boolean;
  hasSermon: boolean;
  hasTranscript: boolean;
  clipsFound: number;
  trimming: boolean;
}): boolean {
  if (!s.hasSource || s.hasSermon || s.trimming) return false;
  return s.hasTranscript || s.clipsFound > 0;
}
