// The live encoder against Playwright's own ffmpeg: frames of a size other than the
// recording's (a followed tab, or the start snapshot that headed Chrome on a retina
// Mac returns at 2x) and a stop before any frame. Skips when Playwright's ffmpeg
// isn't installed.
//
//   bun test tests/encoder.test.ts

import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { ffmpegFailure, findPlaywrightFfmpeg, frameFilter, runProcess, Vp8Encoder } from "../src/daemon/screencast.ts";

// Solid-colour JPEGs, as Chrome's screencast and captureScreenshot send them.
const JPEG = {
  "320x200": Buffer.from("/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYyLjExLjEwMAD/2wBDAAgyMjsyO0RERERERFFLUVRUVFFRUVFUVFRaWlpqampaWlpUVFpaZGRqanN2c21tam12dn19fZaWj4+vr7XX1///xABMAAEBAAAAAAAAAAAAAAAAAAAAAwEBAQAAAAAAAAAAAAAAAAAAAAUQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCADIAUADASIAAhEAAxEA/9oADAMBAAIRAxEAPwCICqmAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/Z", "base64"),
  "640x400": Buffer.from("/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYyLjExLjEwMAD/2wBDAAgyMjsyO0RERERERFFLUVRUVFFRUVFUVFRaWlpqampaWlpUVFpaZGRqanN2c21tam12dn19fZaWj4+vr7XX1///xABMAAEBAAAAAAAAAAAAAAAAAAAAAwEBAQAAAAAAAAAAAAAAAAAAAAUQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAGQAoADASIAAhEAAxEA/9oADAMBAAIRAxEAPwCICqmAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/Z", "base64"),
  "200x400": Buffer.from("/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYyLjExLjEwMAD/2wBDAAgyMjsyO0RERERERFFLUVRUVFFRUVFUVFRaWlpqampaWlpUVFpaZGRqanN2c21tam12dn19fZaWj4+vr7XX1///xABMAAEBAAAAAAAAAAAAAAAAAAAAAwEBAQAAAAAAAAAAAAAAAAAAAAUQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAGQAMgDASIAAhEAAxEA/9oADAMBAAIRAxEAPwCICqmAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/9k=", "base64"),
};

const ffmpeg = await findPlaywrightFfmpeg();
const withFfmpeg = ffmpeg === null ? test.skip : test;
const SIZE = { width: 320, height: 200 };

/** Encodes `frames` (one every 100 ms) live at SIZE and returns the webm's stream line. */
async function encode(frames: readonly Buffer[]): Promise<string> {
  if (ffmpeg === null) throw new Error("no Playwright ffmpeg");
  const dir = mkdtempSync(path.join(os.tmpdir(), "bx-encoder-"));
  try {
    const file = path.join(dir, "video.webm");
    const encoder = new Vp8Encoder(ffmpeg, file, SIZE);
    const t0 = 1_000_000;
    frames.forEach((frame, i) => encoder.push(frame, t0 + i * 100));
    await encoder.close(t0 + frames.length * 100);
    expect(readFileSync(file).subarray(0, 4)).toEqual(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    // Playwright's build has no ffprobe; `-i` alone prints the stream and exits 1.
    const probe = await runProcess(ffmpeg, ["-hide_banner", "-i", file]);
    return probe.output.split("\n").find((l) => l.includes("Video:")) ?? probe.output;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

withFfmpeg("a recording that follows a tab sending bigger frames encodes at its first size", async () => {
  const small = JPEG["320x200"];
  const big = JPEG["640x400"];
  const tall = JPEG["200x400"];
  // Tab 1 at the recording's size, then the followed tab's 2x snapshot and frames, then another shape.
  const stream = await encode([small, small, big, big, big, tall, tall, small]);
  expect(stream).toContain("320x200");
}, 30_000);

withFfmpeg("a 2x snapshot that opens the video is scaled down, not refused", async () => {
  const stream = await encode([JPEG["640x400"], JPEG["320x200"], JPEG["320x200"]]);
  expect(stream).toContain("320x200");
}, 30_000);

withFfmpeg("a recording stopped before any frame says so instead of ffmpeg's error", async () => {
  if (ffmpeg === null) return;
  const dir = mkdtempSync(path.join(os.tmpdir(), "bx-encoder-"));
  try {
    const encoder = new Vp8Encoder(ffmpeg, path.join(dir, "video.webm"), SIZE, { live: true });
    const err: unknown = await encoder.close(Date.now()).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toMatchObject({ code: "internal", message: expect.stringMatching(/^no frame reached the recording before stop/) });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test("frameFilter scales only frames bigger than the canvas, then pads to even sizes", () => {
  expect(frameFilter({ width: 1279, height: 801 })).toBe(
    "scale=w='min(1280,iw)':h='min(802,ih)':force_original_aspect_ratio=decrease,pad=1280:802:0:0:gray,crop=1280:802:0:0",
  );
});

test("ffmpegFailure keeps the cause (first lines) and the ending (last line)", () => {
  const head =
    "[Parsed_pad_0 @ 0x1] Padded dimensions cannot be smaller than input dimensions.\n" +
    "[Parsed_pad_0 @ 0x1] Failed to configure input pad on Parsed_pad_0\n" +
    "[vf#0:0 @ 0x2] Error reinitializing filters!\n";
  const tail = "[vost#0:0/libvpx-vp9 @ 0x3] Terminating thread\n[out#0/webm @ 0x4] Nothing was written into output file\n";
  expect(ffmpegFailure(head, tail)).toBe(
    "[Parsed_pad_0 @ 0x1] Padded dimensions cannot be smaller than input dimensions. | " +
      "[Parsed_pad_0 @ 0x1] Failed to configure input pad on Parsed_pad_0 | " +
      "[out#0/webm @ 0x4] Nothing was written into output file",
  );
  expect(ffmpegFailure("only line\n", "only line\n")).toBe("only line");
  expect(ffmpegFailure("", "")).toBe("");
});
