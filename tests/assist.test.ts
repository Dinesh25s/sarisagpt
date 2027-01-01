import { vi, expect, it, afterEach, beforeEach } from "vitest";
import { Session, speechParts } from "../src/lib/assist/session";
const device = {} as { mic: Recognition };
class Recognition {
  constructor() {
    device.mic = this;
  }
  start() {}
  abort() {}
  stop() {
    this.onend();
  }
  onend = () => {};
  onerror: (e: { error: string }) => void = () => {};
  onresult: (e: unknown) => void = () => {};
  words(text: string, final = true) {
    this.onresult({ results: [{ 0: { transcript: text }, isFinal: final }] });
  }
}
const synth = {
  getVoices: () => [{ voiceURI: "local" }],
  speak: vi.fn(),
  cancel: vi.fn(),
};
const fetchReply = vi.fn(
  async () =>
    new Response(
      [
        { type: "saved", thread: "thread", reply: "id" },
        { type: "text", text: "Hello" },
        { type: "done" },
      ]
        .map((e) => JSON.stringify(e) + "\n")
        .join(""),
    ),
);
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("window", {
    SpeechRecognition: Recognition,
    speechSynthesis: synth,
    SpeechSynthesisUtterance: class {
      constructor(public text: string) {}
    },
  });
  vi.stubGlobal("navigator", { language: "en" });
  vi.stubGlobal("document", { hidden: false });
  vi.stubGlobal("fetch", fetchReply);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("keeps push-to-talk drafts editable and handles denied input without submitting", () => {
  const s = new Session();
  s.update({ review: true });
  s.start();
  device.mic.words("check this");
  s.release();
  expect(s.snapshot()).toMatchObject({ draft: "check this", stage: "Idle" });
  s.start();
  device.mic.onerror({ error: "not-allowed" });
  expect(s.snapshot().notice).toContain("denied");
  expect(fetchReply).not.toHaveBeenCalled();
});
it("waits for playback before hands-free restarts and ignores cancelled playback callbacks", async () => {
  vi.useFakeTimers();
  const s = new Session();
  s.update({ voice: "local", rate: 1.3 });
  s.start(true);
  const first = device.mic;
  device.mic.words("How are you?");
  device.mic.onend();
  await vi.waitFor(() =>
    expect(s.snapshot().stage, s.snapshot().notice).toBe("Speaking"),
  );
  expect(synth.speak.mock.calls[0][0]).toMatchObject({
    rate: 1.3,
    voice: { voiceURI: "local" },
  });
  expect(device.mic).toBe(first);
  synth.speak.mock.calls[0][0].onend();
  vi.advanceTimersByTime(500);
  expect(device.mic).not.toBe(first);
  device.mic.words("again");
  device.mic.onend();
  await vi.waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(2));
  s.stop();
  synth.speak.mock.calls[1][0].onend();
  vi.advanceTimersByTime(500);
  expect(s.snapshot()).toMatchObject({ stage: "Idle", handsFree: false });
  expect(synth.cancel).toHaveBeenCalledOnce();
});
it("never auto-sends interim results or late recognition callbacks", () => {
  const s = new Session();
  s.start(true);
  device.mic.words("unfinished", false);
  device.mic.onend();
  device.mic.words("late");
  device.mic.onend();
  expect(s.snapshot()).toMatchObject({
    draft: "unfinished",
    stage: "Idle",
    handsFree: false,
  });
  expect(fetchReply).not.toHaveBeenCalled();
});
it("interrupts a streamed turn and prevents late speech", async () => {
  const s = new Session();
  s.update({ draft: "test" });
  const task = s.send();
  s.stop();
  await task;
  expect(s.snapshot().turns[0].status).toBe("stopped");
  expect(synth.speak).not.toHaveBeenCalled();
});
it("keeps speech chunks bounded and skips code blocks", () => {
  const parts = speechParts(
    "Hello **world**. " +
      "\x60\x60\x60private code\x60\x60\x60" +
      " long".repeat(250),
  );
  expect(parts.join("")).not.toContain("private code");
  expect(parts.every((p) => p.length <= 182)).toBe(true);
});
it("requires review if a final phrase is followed by an incomplete phrase", () => {
  const s = new Session();
  s.start(true);
  device.mic.onresult({
    results: [
      { isFinal: true, 0: { transcript: "save this" } },
      { isFinal: false, 0: { transcript: "only after tomorrow" } },
    ],
  });
  device.mic.onend();
  expect(s.snapshot().draft).toBe("save this only after tomorrow");
  expect(fetchReply).not.toHaveBeenCalled();
});
it("pauses hands-free when a proposed change requires a decision", async () => {
  fetchReply.mockResolvedValueOnce(
    new Response(
      [
        { type: "saved", reply: "id", thread: "t" },
        {
          type: "tool",
          card: {
            step: 1,
            state: "confirm",
            name: "save_memory",
            title: "Review",
          },
        },
        { type: "done" },
      ]
        .map((e) => JSON.stringify(e) + "\n")
        .join(""),
    ),
  );
  const s = new Session();
  s.start(true);
  device.mic.words("Remember this");
  device.mic.onend();
  await vi.waitFor(() => expect(s.snapshot().turns[0].status).toBe("complete"));
  expect(s.snapshot().handsFree).toBe(false);
  expect(s.snapshot().turns[0].cards[0].state).toBe("confirm");
  expect(fetchReply).toHaveBeenCalledOnce();
});
it("announces device fallback when paid audio is unavailable", async () => {
  vi.stubGlobal("Audio", class {});
  fetchReply.mockResolvedValueOnce(new Response(null, { status: 429 }));
  const session = new Session();
  session.update({ voice: "Charon", language: "te-IN" });
  session.speak("నమస్కారం.");
  await vi.waitFor(() => expect(synth.speak).toHaveBeenCalledOnce());
  expect(session.snapshot().notice).toContain("browser voice");
  expect(synth.speak.mock.calls[0][0].lang).toBe("te-IN");
  session.stop();
});
