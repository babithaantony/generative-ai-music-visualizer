"use client";

import { useEffect, useRef, useState } from "react";
import Canvas from "./canvas";
import PitchDetection from "./utils/pitchDetection";

const NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

export default function Notes() {
  const [detectedNotes, setDetectedNotes] = useState("--");
  const [status, setStatus] = useState("Click Start to enable microphone");
  const [isStarting, setIsStarting] = useState(false);
  const [isStarted, setIsStarted] = useState(false);
  const detectorRef = useRef(null);
  const activeRef = useRef(true);
  const stableNoteRef = useRef({ candidate: null, count: 0 });

  useEffect(() => {
    if (!isStarted) return;

    let audioContext;
    let stream;
    let rafId = 0;
    activeRef.current = true;

    const setup = async () => {
      try {
        const AudioContextCtor =
          window.AudioContext || window.webkitAudioContext;
        if (!AudioContextCtor) {
          throw new Error("Web Audio API is not supported in this browser.");
        }

        audioContext = new AudioContextCtor();
        await audioContext.resume();

        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          video: false,
        });

        setStatus("Loading pitch model...");
        detectorRef.current = new PitchDetection(
          "/model/model.json",
          audioContext,
          stream,
          (error) => {
            if (error) {
              console.error("Pitch model failed to load:", error);
              const message =
                error instanceof Error ? error.message : "Unknown error";
              setStatus(`Failed to load pitch model: ${message}`);
              return;
            }

            setStatus("Listening...");

            let misses = 0;

            const loop = () => {
              if (!activeRef.current || !detectorRef.current) return;

              detectorRef.current.getPitchResult((pitchError, result) => {
                if (pitchError) {
                  console.error("Pitch detection error:", pitchError);
                  setStatus("Pitch detection error");
                } else if (result?.frequency) {
                  misses = 0;
                  const { frequency, confidence = 0, rms = 0 } = result;
                  const note = frequencyToNote(frequency);
                  if (note) {
                    if (stableNoteRef.current.candidate === note) {
                      stableNoteRef.current.count += 1;
                    } else {
                      stableNoteRef.current = { candidate: note, count: 1 };
                    }

                    if (stableNoteRef.current.count >= 3) {
                      setDetectedNotes(note);
                    }

                    setStatus(
                      `Listening (${Math.round(frequency)} Hz, conf ${confidence.toFixed(2)}, rms ${rms.toFixed(3)})`,
                    );
                  }
                } else {
                  misses += 1;
                  stableNoteRef.current = { candidate: null, count: 0 };
                  if (misses > 30) {
                    setDetectedNotes("--");
                  }
                  if (misses % 20 === 0) {
                    setStatus("Listening... no pitch detected yet");
                  }
                }

                if (activeRef.current) {
                  rafId = window.requestAnimationFrame(loop);
                }
              });
            };

            rafId = window.requestAnimationFrame(loop);
          },
        );
      } catch (error) {
        console.error("Failed to start microphone/pitch detection:", error);
        const message =
          error instanceof Error ? error.message : "Unknown error";
        setStatus(`Microphone failed: ${message}`);
        setIsStarted(false);
      } finally {
        setIsStarting(false);
      }
    };

    setup();

    return () => {
      activeRef.current = false;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }

      if (
        detectorRef.current &&
        typeof detectorRef.current.dispose === "function"
      ) {
        detectorRef.current.dispose();
      }
      stableNoteRef.current = { candidate: null, count: 0 };

      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }

      if (audioContext && typeof audioContext.close === "function") {
        audioContext.close().catch(() => {});
      }
    };
  }, [isStarted]);

  return (
    <section>
      <div>Detected Notes: {detectedNotes}</div>
      <div className="text-sm text-zinc-500">{status}</div>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => {
            if (isStarting || isStarted) return;
            setIsStarting(true);
            setStatus("Initializing microphone...");
            setIsStarted(true);
          }}
          disabled={isStarting || isStarted}
          className="rounded bg-zinc-900 px-3 py-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isStarted ? "Microphone Started" : isStarting ? "Starting..." : "Start Microphone"}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!isStarted) return;
            setIsStarted(false);
            setIsStarting(false);
            setDetectedNotes("--");
            setStatus("Microphone stopped");
          }}
          disabled={!isStarted}
          className="rounded border border-zinc-700 px-3 py-2 text-sm text-zinc-200 disabled:cursor-not-allowed disabled:opacity-60"
        >
          Stop Microphone
        </button>
      </div>
      <Canvas note={NOTE_NAMES.includes(detectedNotes) ? detectedNotes : undefined} />
    </section>
  );
}

function frequencyToNote(frequency) {
  if (!Number.isFinite(frequency) || frequency <= 0) return null;
  const midi = Math.round(12 * (Math.log(frequency / 440) / Math.log(2)) + 69);
  return NOTE_NAMES[((midi % 12) + 12) % 12] ?? null;
}
