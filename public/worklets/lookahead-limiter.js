/**
 * Transparent Lookahead Peak Limiter (AudioWorkletProcessor)
 * - 4ms lookahead circular buffer per channel (zero allocations inside process())
 * - Brickwall ceiling at -1.0 dBTP (~0.89125 linear) with smooth attack/release
 */
class LookaheadLimiterProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      {
        name: 'ceilingDb',
        defaultValue: -1.0,
        minValue: -6.0,
        maxValue: -0.1,
        automationRate: 'k-rate',
      },
      {
        name: 'releaseSec',
        defaultValue: 0.08,
        minValue: 0.02,
        maxValue: 0.5,
        automationRate: 'k-rate',
      },
    ];
  }

  constructor() {
    super();
    this.lookaheadSamples = Math.max(16, Math.round(sampleRate * 0.004));
    this.bufSize = this.lookaheadSamples + 256;
    this.delayL = new Float32Array(this.bufSize);
    this.delayR = new Float32Array(this.bufSize);
    this.peakBuf = new Float32Array(this.bufSize);
    this.writeIndex = 0;
    this.currentGain = 1.0;
    this.attackCoeff = Math.exp(-1.0 / Math.max(1, this.lookaheadSamples * 0.5));
    this.meterCounter = 0;
    this.minGainInWindow = 1.0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0 || !output || output.length === 0) {
      return true;
    }

    const inL = input[0];
    const inR = input.length > 1 ? input[1] : input[0];
    const outL = output[0];
    const outR = output.length > 1 ? output[1] : null;
    const frames = inL.length;

    const ceilingDb = parameters.ceilingDb[0];
    const ceiling = Math.pow(10, ceilingDb / 20);
    const releaseSec = parameters.releaseSec[0];
    const releaseCoeff = Math.exp(-1.0 / Math.max(1, sampleRate * releaseSec));

    const bufSize = this.bufSize;
    const lookahead = this.lookaheadSamples;
    const delayL = this.delayL;
    const delayR = this.delayR;
    const peakBuf = this.peakBuf;
    let writeIdx = this.writeIndex;
    let gain = this.currentGain;
    let minGain = this.minGainInWindow;

    for (let i = 0; i < frames; i++) {
      const sL = inL[i];
      const sR = inR[i];
      delayL[writeIdx] = sL;
      delayR[writeIdx] = sR;

      const absL = sL < 0 ? -sL : sL;
      const absR = sR < 0 ? -sR : sR;
      const samplePeak = absL > absR ? absL : absR;
      peakBuf[writeIdx] = samplePeak;

      // Scan lookahead window for maximum peak (small window ~176 samples @ 44.1kHz)
      let maxPeak = samplePeak;
      let scanIdx = writeIdx;
      for (let k = 1; k < lookahead; k++) {
        scanIdx = scanIdx === 0 ? bufSize - 1 : scanIdx - 1;
        const p = peakBuf[scanIdx];
        if (p > maxPeak) maxPeak = p;
      }

      const targetGain = maxPeak > ceiling ? ceiling / maxPeak : 1.0;

      if (targetGain < gain) {
        gain = this.attackCoeff * gain + (1.0 - this.attackCoeff) * targetGain;
        if (gain < targetGain) gain = targetGain;
      } else {
        gain = releaseCoeff * gain + (1.0 - releaseCoeff) * targetGain;
        if (gain > 1.0) gain = 1.0;
      }

      if (gain < minGain) minGain = gain;

      let readIdx = writeIdx - lookahead;
      if (readIdx < 0) readIdx += bufSize;

      // Safety hard-clamp after smooth lookahead gain to guarantee zero overshoot
      let yL = delayL[readIdx] * gain;
      let yR = delayR[readIdx] * gain;
      if (yL > ceiling) yL = ceiling;
      else if (yL < -ceiling) yL = -ceiling;
      if (yR > ceiling) yR = ceiling;
      else if (yR < -ceiling) yR = -ceiling;

      outL[i] = yL;
      if (outR) outR[i] = yR;

      writeIdx++;
      if (writeIdx >= bufSize) writeIdx = 0;
    }

    this.writeIndex = writeIdx;
    this.currentGain = gain;
    this.minGainInWindow = minGain;

    // Report gain reduction gently every ~20 blocks (~60ms)
    this.meterCounter++;
    if (this.meterCounter >= 20) {
      this.meterCounter = 0;
      const grDb = this.minGainInWindow < 0.9999 ? 20 * Math.log10(this.minGainInWindow) : 0;
      this.port.postMessage({ gainReductionDb: grDb });
      this.minGainInWindow = 1.0;
    }

    return true;
  }
}

registerProcessor('lookahead-limiter', LookaheadLimiterProcessor);
