import { describe, expect, it } from "vitest";

import { isStuckUntrimmed, sermonFile } from "./sermonFile";

/**
 * Which file is the sermon.
 *
 * "The sermon_master" used to be the answer, asked separately all over the
 * app. A recording uploaded already cut never gets one — there is nothing to
 * trim — so every place that asked concluded this sermon had no sermon.
 */

const source = { _id: "src", kind: "source_video", usedAsSermon: false };
const marked = { _id: "src", kind: "source_video", usedAsSermon: true };
const master = { _id: "mst", kind: "sermon_master", usedAsSermon: false };
const cover = { _id: "cov", kind: "sermon_thumbnail", usedAsSermon: false };

describe("sermonFile", () => {
  it("is the master when the sermon was cut out of a service", () => {
    expect(sermonFile([source, master, cover])).toBe(master);
  });

  it("is the upload once somebody has said it is already the sermon", () => {
    expect(sermonFile([marked, cover])).toBe(marked);
  });

  it("is nothing for an upload nobody has said that about", () => {
    // It may be the whole service. Treating it as the sermon by default is
    // how two hours of worship and notices goes to YouTube under the
    // sermon's title.
    expect(sermonFile([source, cover])).toBeNull();
  });

  it("is nothing before anything is uploaded", () => {
    expect(sermonFile([])).toBeNull();
  });

  it("prefers a master if the two ever coexist", () => {
    expect(sermonFile([marked, master])).toBe(master);
  });

  it("copes with a backend that has not learned the flag yet", () => {
    // The studio and the backend deploy separately. An asset with no
    // usedAsSermon at all is simply not marked.
    expect(sermonFile([{ _id: "src", kind: "source_video" }])).toBeNull();
  });
});

describe("isStuckUntrimmed", () => {
  const base = {
    hasSource: true,
    hasSermon: false,
    hasTranscript: false,
    clipsFound: 0,
    trimming: false,
  };

  it("is a sermon worked on without ever being trimmed or marked", () => {
    expect(isStuckUntrimmed({ ...base, hasTranscript: true })).toBe(true);
    expect(isStuckUntrimmed({ ...base, clipsFound: 4 })).toBe(true);
  });

  it("is not a fresh upload — that one just has not been trimmed yet", () => {
    expect(isStuckUntrimmed(base)).toBe(false);
  });

  it("is not a sermon that already has its file", () => {
    expect(
      isStuckUntrimmed({ ...base, hasSermon: true, hasTranscript: true }),
    ).toBe(false);
  });

  it("is not one being trimmed right now", () => {
    expect(
      isStuckUntrimmed({ ...base, hasTranscript: true, trimming: true }),
    ).toBe(false);
  });

  it("is not one with nothing uploaded", () => {
    expect(
      isStuckUntrimmed({ ...base, hasSource: false, hasTranscript: true }),
    ).toBe(false);
  });
});
