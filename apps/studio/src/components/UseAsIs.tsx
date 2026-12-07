import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/api";
import type { Id } from "@convex/dataModel";
import { useState } from "react";

import { errorText } from "../lib/errorText";

/**
 * "This is already just the sermon — use it as is."
 *
 * A recording uploaded already topped and tailed has nothing to trim. The
 * Source room used to offer it a trim anyway, and nothing else: no
 * transcription started, the rail stayed amber, YouTube asked for a cut
 * that could not be made. Trimming it from 0:00 to the end worked, at the
 * price of storing the same gigabytes twice.
 *
 * This says the thing directly. It marks the upload as the sermon without
 * copying it, and sets going exactly what a trim sets going.
 *
 * Always a person's decision. A forty-minute file might be a sermon or a
 * short service, and getting that wrong writes a blog post about the
 * notices — so nothing here is ever pressed on somebody's behalf.
 */
export function UseAsIs({
  assetId,
  prominent = false,
}: {
  assetId: Id<"amplifyAssets">;
  /**
   * For a sermon already transcribed or clipped without being trimmed —
   * the ones stuck from before this existed. There the question is the
   * main thing on the page, not a footnote to the trim.
   */
  prominent?: boolean;
}) {
  const useAsSermon = useMutation(api.amplifyWorker.useAsSermon);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const press = async () => {
    setBusy(true);
    setError(null);
    try {
      await useAsSermon({ assetId });
    } catch (e) {
      setError(errorText(e, "Could not do that"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="use-as-is"
      data-prominent={String(prominent)}
      className={`card grid gap-2.5 ${prominent ? "border-brand p-5" : "p-4"}`}
    >
      <div className="grid gap-1">
        <p className="card-title">
          {prominent
            ? "Is this recording already just the sermon?"
            : "Already just the sermon?"}
        </p>
        <p className="max-w-prose text-[0.8125rem] text-muted">
          {prominent
            ? "This sermon has been worked on but never trimmed, so Amplify is still waiting for a cut. If the upload starts and ends with the preaching, say so: it finishes this step and lets the full video go to YouTube. Nothing already written is touched."
            : "If the file you uploaded starts and ends with the preaching, there is nothing to trim. Say so and it is transcribed straight away, the same as after a trim, without storing the video twice."}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          disabled={busy}
          onClick={() => void press()}
          data-role="use-as-is"
          className={
            prominent
              ? "rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-ink/85 disabled:opacity-40"
              : "rounded-lg border border-border bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:border-border-strong disabled:opacity-40"
          }
        >
          {busy ? "Starting…" : "This is already just the sermon — use it as is"}
        </button>
        {prominent && (
          <span className="text-2xs text-muted">
            If it is the whole service, trim it below instead.
          </span>
        )}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

/**
 * The line under the recording once it is being used as the sermon, and the
 * way back.
 *
 * The way back exists because the press is one click and a whole service is
 * an easy thing to upload by habit. It goes away once something has been
 * built on the claim — clips found in the file, the file sent to YouTube —
 * and says which, rather than leaving a dead link.
 */
export function UsedAsIs({
  projectId,
  assetId,
}: {
  projectId: Id<"amplifyProjects">;
  assetId: Id<"amplifyAssets">;
}) {
  const held = useQuery(api.amplifyWorker.canUndoUseAsSermon, { projectId });
  const undo = useMutation(api.amplifyWorker.undoUseAsSermon);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <span className="w-full text-[0.8125rem] text-muted">
      Used as uploaded — this recording is the sermon, so there is nothing to
      trim.{" "}
      {held === null && (
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await undo({ assetId });
            } catch (e) {
              setError(errorText(e, "Could not undo that"));
            } finally {
              setBusy(false);
            }
          }}
          title="For when this turns out to be the whole service after all."
          className="underline hover:text-ink disabled:opacity-40"
        >
          {busy ? "Undoing…" : "Undo"}
        </button>
      )}
      {typeof held === "string" && <span className="text-faint">{held}</span>}
      {error && <span className="block text-danger">{error}</span>}
    </span>
  );
}
