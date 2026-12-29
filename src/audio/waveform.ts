export function extractWaveformPeaks(buffer: AudioBuffer, bucketCount = 56): number[] {
  const data = buffer.getChannelData(0);
  if (data.length === 0) return Array(bucketCount).fill(0.05);

  const step = Math.max(1, Math.floor(data.length / bucketCount));
  const peaks: number[] = [];
  let maxPeak = 0;

  for (let b = 0; b < bucketCount; b++) {
    const start = b * step;
    const end = Math.min(data.length, start + step);
    let localPeak = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(data[i]);
      if (v > localPeak) localPeak = v;
    }
    peaks.push(localPeak);
    if (localPeak > maxPeak) maxPeak = localPeak;
  }

  const norm = maxPeak > 0.01 ? maxPeak : 1;
  return peaks.map((p) => Number(Math.max(0.06, Math.min(1, p / norm)).toFixed(3)));
}
