export interface PitchDetectionResult {
  frequency: number | null;
  rms: number;
}

/**
 * Reusable autocorrelation pitch detector tuned for electric guitar range (65Hz – 1400Hz).
 * Reuses its correlation scratch buffer across calls to avoid per-frame GC churn.
 */
export class GuitarPitchDetector {
  private corrBuf: Float32Array = new Float32Array(0);

  public detect(buf: Float32Array, sampleRate: number): PitchDetectionResult {
    const size = buf.length;
    if (size < 64) return { frequency: null, rms: 0 };

    let sumSq = 0;
    for (let i = 0; i < size; i++) {
      sumSq += buf[i] * buf[i];
    }
    const rms = Math.sqrt(sumSq / size);
    if (rms < 0.012) {
      return { frequency: null, rms };
    }

    const minLag = Math.max(2, Math.floor(sampleRate / 1400));
    const maxLag = Math.min(size - 2, Math.floor(sampleRate / 65));
    if (maxLag <= minLag) return { frequency: null, rms };

    if (this.corrBuf.length < maxLag + 1) {
      this.corrBuf = new Float32Array(maxLag + 1);
    }
    const corr = this.corrBuf;

    // Zero-lag energy for clarity threshold
    let zeroLag = 0;
    const windowSize = size - maxLag;
    for (let i = 0; i < windowSize; i++) {
      zeroLag += buf[i] * buf[i];
    }
    if (zeroLag <= 0) return { frequency: null, rms };

    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i < windowSize; i++) {
        sum += buf[i] * buf[i + lag];
      }
      corr[lag] = sum;
    }

    // Move past the initial downward slope from lag 0
    let d = minLag;
    while (d + 1 <= maxLag && corr[d] > corr[d + 1]) {
      d++;
    }

    let maxVal = -Infinity;
    for (let lag = d; lag <= maxLag; lag++) {
      if (corr[lag] > maxVal) {
        maxVal = corr[lag];
      }
    }

    // Require clear periodicity relative to signal energy to reject room noise
    if (maxVal < zeroLag * 0.25) {
      return { frequency: null, rms };
    }

    // Pick the FIRST strong local peak (>= 88% of global max) to prevent octave/subharmonic jumps
    const peakThreshold = maxVal * 0.88;
    let bestLag = -1;
    for (let lag = Math.max(d, minLag + 1); lag < maxLag; lag++) {
      if (corr[lag] >= peakThreshold && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
        bestLag = lag;
        break;
      }
    }

    if (bestLag <= minLag || bestLag >= maxLag) {
      return { frequency: null, rms };
    }

    // Parabolic interpolation around bestLag
    const x1 = corr[bestLag - 1];
    const x2 = corr[bestLag];
    const x3 = corr[bestLag + 1];
    const denom = 2 * x2 - x1 - x3;
    const shift = denom !== 0 ? (x3 - x1) / (2 * denom) : 0;

    return {
      frequency: sampleRate / (bestLag + shift),
      rms,
    };
  }
}
