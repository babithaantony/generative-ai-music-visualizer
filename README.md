# Generative AI Music Visualizer

A real-time music visualizer that uses AI-powered pitch detection to identify musical notes from your microphone and render them as a visual canvas animation.

## How It Works

1. Captures live audio from your microphone via the Web Audio API
2. Runs the captured audio through a locally-hosted [CREPE](https://github.com/marl/crepe) (Convolutional Representation for Pitch Estimation) TensorFlow.js model
3. Converts the detected frequency to the nearest musical note (C through B, including sharps)
4. Renders the note as a colored circle on a p5.js canvas, positioned along a note-mapped horizontal axis

A stability filter requires a note to appear in at least 3 consecutive frames before it is displayed, reducing jitter from transient noise.

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| UI | React 19, TypeScript |
| Styling | Tailwind CSS v4 |
| AI / ML | TensorFlow.js v4 (CREPE model, CPU backend) |
| Visualization | p5.js v2 |
| Package manager | pnpm |

## Getting Started

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser, then click **Start Microphone** and sing or play an instrument. The detected note and its position on the canvas update in real time.

> The CREPE model weights (`public/model/`) are loaded locally — no external API calls are made for inference.

## Project Structure

```
app/
  page.tsx              # Root page
  notes.jsx             # Microphone control, pitch detection loop, note display
  canvas.tsx            # p5.js canvas — renders note position visually
  utils/
    pitchDetection.js   # CREPE model wrapper (ml5-style API)
    callCallback.js     # Promise/callback bridge utility
public/
  model/
    model.json          # CREPE TensorFlow.js model manifest
    group*-shard*       # Model weight shards
```

## Detection Parameters

| Parameter | Value | Notes |
|---|---|---|
| Sample rate | 16 000 Hz | CREPE native rate; mic audio is resampled |
| Input frame size | 1 024 samples | |
| Confidence threshold | 0.18 | Frames below this are discarded |
| Min RMS | 0.01 | Silence gate |
| Frequency range | 60 – 1 400 Hz | ~B1 to F6 |
| Stability frames | 3 | Consecutive matching frames required |

## Browser Requirements

- Chrome or Edge recommended (best Web Audio API support)
- Microphone permission required
- JavaScript must be enabled
