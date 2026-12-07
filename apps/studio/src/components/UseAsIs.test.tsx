import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * "This is already just the sermon — use it as is."
 *
 * The way through for a recording uploaded already cut. Before it, the only
 * thing the Source room offered such a file was a trim with nothing to trim,
 * and everything that waited on the trim waited for ever.
 */

const useAsSermon = vi.fn();
const undo = vi.fn();
let held: string | null | undefined;

vi.mock("convex/react", () => ({
  useQuery: () => held,
  useMutation: (ref: unknown) =>
    String(ref).includes("undo") ? undo : useAsSermon,
}));

vi.mock("@convex/api", () => ({
  api: {
    amplifyWorker: {
      useAsSermon: "amplifyWorker:useAsSermon",
      undoUseAsSermon: "amplifyWorker:undoUseAsSermon",
      canUndoUseAsSermon: "amplifyWorker:canUndoUseAsSermon",
    },
  },
}));

import { UseAsIs, UsedAsIs } from "./UseAsIs";

const ASSET = "asset_1" as never;
const PROJECT = "proj_1" as never;

beforeEach(() => {
  held = null;
  useAsSermon.mockReset().mockResolvedValue(null);
  undo.mockReset().mockResolvedValue(null);
});

describe("offering to use the upload as it is", () => {
  it("marks the upload when pressed", async () => {
    render(<UseAsIs assetId={ASSET} />);
    fireEvent.click(screen.getByRole("button", { name: /use it as is/i }));
    await waitFor(() =>
      expect(useAsSermon).toHaveBeenCalledWith({ assetId: ASSET }),
    );
  });

  it("says what pressing it sets going", () => {
    render(<UseAsIs assetId={ASSET} />);
    expect(screen.getByText(/transcrib/i)).toBeTruthy();
  });

  it("is quiet beside the trim on a fresh upload", () => {
    render(<UseAsIs assetId={ASSET} />);
    expect(screen.getByTestId("use-as-is").dataset.prominent).toBe("false");
  });

  it("is the loud thing on a sermon that was worked on untrimmed", () => {
    // The sermons that were stuck before this existed. Nothing marks them
    // automatically; the question is put where it cannot be missed.
    render(<UseAsIs assetId={ASSET} prominent />);
    expect(screen.getByTestId("use-as-is").dataset.prominent).toBe("true");
    expect(screen.getByText(/never trimmed/i)).toBeTruthy();
  });

  it("shows the backend's refusal rather than swallowing it", async () => {
    useAsSermon.mockRejectedValue(
      new Error("This recording is being trimmed right now."),
    );
    render(<UseAsIs assetId={ASSET} />);
    fireEvent.click(screen.getByRole("button", { name: /use it as is/i }));
    expect(await screen.findByText(/being trimmed/i)).toBeTruthy();
  });
});

describe("an upload being used as the sermon", () => {
  it("says so, and offers the way back", async () => {
    render(<UsedAsIs projectId={PROJECT} assetId={ASSET} />);
    expect(screen.getByText(/used as uploaded/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /undo/i }));
    await waitFor(() => expect(undo).toHaveBeenCalledWith({ assetId: ASSET }));
  });

  it("says why there is no way back once something depends on it", () => {
    held = "Clips have been found in this file. It stays the sermon.";
    render(<UsedAsIs projectId={PROJECT} assetId={ASSET} />);
    expect(screen.queryByRole("button", { name: /undo/i })).toBeNull();
    expect(screen.getByText(/clips have been found/i)).toBeTruthy();
  });

  it("offers nothing until it knows whether it can be undone", () => {
    held = undefined;
    render(<UsedAsIs projectId={PROJECT} assetId={ASSET} />);
    expect(screen.queryByRole("button", { name: /undo/i })).toBeNull();
  });
});
