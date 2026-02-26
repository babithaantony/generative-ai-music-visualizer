// Copyright (c) 2018 ml5
//
// This software is released under the MIT License.
// https://opensource.org/licenses/MIT

/*
 * CREPE Pitch Detection model wrapper (ml5-style API)
 * Based on the ml5 pitchDetection utility / CREPE tfjs model usage.
 */

import * as tf from "@tensorflow/tfjs";
import callCallback from "./callCallback";

const CREPE_SAMPLE_RATE = 16000;
const CREPE_INPUT_SIZE = 1024;
// The browser/mic chain can reduce confidence significantly in real-time use.
const CONFIDENCE_THRESHOLD = 0.18;
const MIN_INPUT_RMS = 0.01;
const MIN_FREQUENCY = 60;
const MAX_FREQUENCY = 1400;

// CREPE bin-to-cents mapping constant used by the original implementation.
const CREPE_CENTS_OFFSET = 1997.3794084376191;
const CREPE_BINS = 360;
const CREPE_BIN_CENTS = 20;
const MODEL_LOAD_TIMEOUT_MS = 15000;

function withTimeout(promise, timeoutMs, label) {
  let timeoutId;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timeoutId);
  });
}

function argMax(values) {
  let index = 0;
  let max = -Infinity;
  for (let i = 0; i < values.length; i += 1) {
    if (values[i] > max) {
      max = values[i];
      index = i;
    }
  }
  return index;
}

function centsToFrequency(cents) {
  return 10 * 2 ** (cents / 1200);
}

function decodeCrepeActivation(activation) {
  const peak = argMax(activation);
  const confidence = activation[peak];

  if (!Number.isFinite(confidence) || confidence < CONFIDENCE_THRESHOLD) {
    return { frequency: null, confidence: confidence ?? 0 };
  }

  const from = Math.max(0, peak - 4);
  const to = Math.min(activation.length - 1, peak + 4);

  let weightedSum = 0;
  let totalWeight = 0;

  for (let i = from; i <= to; i += 1) {
    const weight = Math.max(0, activation[i]);
    const cents = CREPE_CENTS_OFFSET + i * CREPE_BIN_CENTS;
    weightedSum += cents * weight;
    totalWeight += weight;
  }

  const cents =
    totalWeight > 0
      ? weightedSum / totalWeight
      : CREPE_CENTS_OFFSET + peak * CREPE_BIN_CENTS;

  return {
    frequency: centsToFrequency(cents),
    confidence,
  };
}

function normalizeInput(buffer) {
  let mean = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    mean += buffer[i];
  }
  mean /= buffer.length;

  let variance = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const centered = buffer[i] - mean;
    variance += centered * centered;
  }
  variance /= buffer.length;

  const std = Math.sqrt(variance) || 1;
  const out = new Float32Array(buffer.length);
  for (let i = 0; i < buffer.length; i += 1) {
    out[i] = (buffer[i] - mean) / std;
  }
  return out;
}

function computeRms(buffer) {
  let sum = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    sum += buffer[i] * buffer[i];
  }
  return Math.sqrt(sum / buffer.length);
}

function linearResample(source, targetLength) {
  if (source.length === targetLength) {
    return new Float32Array(source);
  }

  const out = new Float32Array(targetLength);
  const scale = (source.length - 1) / (targetLength - 1);

  for (let i = 0; i < targetLength; i += 1) {
    const pos = i * scale;
    const left = Math.floor(pos);
    const right = Math.min(source.length - 1, left + 1);
    const alpha = pos - left;
    out[i] = source[left] * (1 - alpha) + source[right] * alpha;
  }

  return out;
}

export default class PitchDetection {
  /**
   * Create a pitchDetection (ml5-style).
   * @param {string|Object} model - Path to CREPE model.json or preloaded tf model.
   * @param {AudioContext} audioContext - Browser AudioContext.
   * @param {MediaStream} stream - Media stream to use.
   * @param {Function} callback - Optional callback when model is ready.
   */
  constructor(model, audioContext, stream, callback) {
    this.model = model;
    this.audioContext = audioContext;
    this.stream = stream;
    this.ready = false;

    this.tfModel = null;
    this.analyser = null;
    this.mediaStreamSource = null;
    this.frameBuffer = null;

    // 4096 provides enough samples to downsample to 1024 at typical 44.1/48kHz rates.
    this.fftSize = 4096;

    callCallback(this.initialize(), callback);
  }

  async initialize() {
    if (!this.audioContext) {
      throw new Error("audioContext is required.");
    }
    if (!this.stream) {
      throw new Error("stream is required.");
    }

    await tf.ready();
    if (tf.getBackend() !== "cpu") {
      try {
        await tf.setBackend("cpu");
      } catch {
        // Fall back to whichever backend tfjs selected.
      }
      await tf.ready();
    }

    if (typeof this.model === "string") {
      this.tfModel = await withTimeout(
        tf.loadLayersModel(this.model),
        MODEL_LOAD_TIMEOUT_MS,
        "CREPE model load",
      );
    } else if (this.model && typeof this.model.predict === "function") {
      this.tfModel = this.model;
    } else {
      throw new Error(
        "model must be a CREPE model.json path or a TensorFlow.js model.",
      );
    }

    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = this.fftSize;
    this.analyser.smoothingTimeConstant = 0;

    this.mediaStreamSource = this.audioContext.createMediaStreamSource(
      this.stream,
    );
    this.mediaStreamSource.connect(this.analyser);

    this.frameBuffer = new Float32Array(this.analyser.fftSize);
    this.ready = true;
    return this;
  }

  _collectCrepeFrame() {
    this.analyser.getFloatTimeDomainData(this.frameBuffer);

    const ratio = this.audioContext.sampleRate / CREPE_SAMPLE_RATE;
    const requiredSourceSamples = Math.max(
      CREPE_INPUT_SIZE,
      Math.min(this.frameBuffer.length, Math.round(CREPE_INPUT_SIZE * ratio)),
    );

    const start = this.frameBuffer.length - requiredSourceSamples;
    const slice = this.frameBuffer.subarray(start);
    const resampled = linearResample(slice, CREPE_INPUT_SIZE);
    const rms = computeRms(resampled);
    return { frame: normalizeInput(resampled), rms };
  }

  /**
   * Get current pitch estimate.
   * Callback receives (error, frequency).
   */
  getPitch(callback) {
    const promise = this.getPitchResult().then((result) => result.frequency);
    return callCallback(promise, callback);
  }

  /**
   * Get current pitch result with debug metadata.
   * Callback receives (error, { frequency, confidence, rms }).
   */
  getPitchResult(callback) {
    const promise = (async () => {
      if (!this.ready || !this.tfModel || !this.analyser) {
        throw new Error("PitchDetection model is not ready yet.");
      }

      const { frame, rms } = this._collectCrepeFrame();
      if (rms < MIN_INPUT_RMS) {
        return { frequency: null, confidence: 0, rms };
      }

      const result = tf.tidy(() => {
        const input = tf.tensor(frame, [1, CREPE_INPUT_SIZE]);
        const prediction = this.tfModel.predict(input);
        const output = Array.isArray(prediction) ? prediction[0] : prediction;
        const activations = output.dataSync();
        const decoded = decodeCrepeActivation(activations);
        return decoded;
      });

      const frequency =
        result.frequency &&
        result.frequency >= MIN_FREQUENCY &&
        result.frequency <= MAX_FREQUENCY
          ? result.frequency
          : null;

      return {
        frequency,
        confidence: result.confidence ?? 0,
        rms,
      };
    })();

    return callCallback(promise, callback);
  }

  dispose() {
    if (this.mediaStreamSource) {
      try {
        this.mediaStreamSource.disconnect();
      } catch {
        // no-op
      }
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // no-op
      }
    }
    if (this.tfModel && typeof this.tfModel.dispose === "function") {
      try {
        this.tfModel.dispose();
      } catch {
        // no-op
      }
    }
    this.ready = false;
  }
}

export { decodeCrepeActivation, normalizeInput, linearResample, CREPE_BINS };
