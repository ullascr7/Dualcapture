import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNormalizedCrop,
  generateGlCropMatrix,
  checkAudioVideoSync,
  transitionRecordingState,
  calculateRecommendedBitrate
} from './cropMath.js';

test('Bitrate calculator selects high-quality bitrates for 4K and 1080p profiles', () => {
  const b4k30 = calculateRecommendedBitrate('4K', 30, false);
  assert.equal(b4k30, 35_000_000); // 35 Mbps

  const b4k60 = calculateRecommendedBitrate('4K', 60, false);
  assert.equal(b4k60, 47_250_000); // 47.25 Mbps

  const b1080p30 = calculateRecommendedBitrate('1080P', 30, false);
  assert.equal(b1080p30, 16_000_000); // 16 Mbps

  const b1080pHevc = calculateRecommendedBitrate('1080P', 30, true);
  assert.ok(b1080pHevc < b1080p30); // HEVC should be ~78% of AVC
});

test('9:16 vertical crop from 16:9 4K source (3840x2160) is properly centered', () => {
  // Source is 16:9 (1.7778), target is 9:16 (0.5625)
  const result = calculateNormalizedCrop(3840, 2160, 9 / 16, 0, 0);
  
  // Height must be full 1.0 (pillar-box crop)
  assert.equal(result.crop.height, 1.0);
  assert.equal(result.crop.y, 0);

  // Expected width: (9/16) / (16/9) = 81 / 256 = 0.31640625
  const expectedWidth = 81 / 256;
  assert.ok(Math.abs(result.crop.width - expectedWidth) < 1e-6);

  // X should be centered: (1 - 0.31640625) / 2 = 0.341796875
  const expectedX = (1 - expectedWidth) / 2;
  assert.ok(Math.abs(result.crop.x - expectedX) < 1e-6);
});

test('16:9 horizontal crop from 16:9 source is full frame (no-op)', () => {
  const result = calculateNormalizedCrop(3840, 2160, 16 / 9, 0, 0);
  assert.equal(result.crop.width, 1.0);
  assert.equal(result.crop.height, 1.0);
  assert.equal(result.crop.x, 0);
  assert.equal(result.crop.y, 0);
});

test('9:16 crop respects horizontal pan offset within [0, 1] bounds', () => {
  // Pan fully to the left (-1.0)
  const leftResult = calculateNormalizedCrop(1920, 1080, 9 / 16, -1.0, 0);
  assert.equal(leftResult.crop.x, 0);
  assert.equal(leftResult.crop.height, 1.0);

  // Pan fully to the right (+1.0)
  const rightResult = calculateNormalizedCrop(1920, 1080, 9 / 16, 1.0, 0);
  assert.ok(Math.abs(rightResult.crop.x + rightResult.crop.width - 1.0) < 1e-6);

  // Extreme pan values outside [-1, 1] should clamp cleanly
  const extremeResult = calculateNormalizedCrop(1920, 1080, 9 / 16, 5.0, 0);
  assert.ok(extremeResult.crop.x >= 0 && extremeResult.crop.x + extremeResult.crop.width <= 1.0);
});

test('OpenGL crop matrix generation sets diagonal scaling and offset translations', () => {
  const crop = { x: 0.25, y: 0.1, width: 0.5, height: 0.8 };
  const mat = generateGlCropMatrix(crop);

  assert.ok(Math.abs(mat[0] - 0.5) < 1e-6);  // scaleX
  assert.ok(Math.abs(mat[5] - 0.8) < 1e-6);  // scaleY
  assert.ok(Math.abs(mat[10] - 1.0) < 1e-6); // scaleZ
  assert.ok(Math.abs(mat[15] - 1.0) < 1e-6); // scaleW
  assert.ok(Math.abs(mat[12] - 0.25) < 1e-6); // translateX
  assert.ok(Math.abs(mat[13] - 0.1) < 1e-6);  // translateY
});

test('Timestamp synchronization detects tight sync and excessive drift', () => {
  // Exact sync
  const exact = checkAudioVideoSync(1000000, 1000000);
  assert.equal(exact.inSync, true);
  assert.equal(exact.driftMs, 0);

  // 15ms drift (standard frame threshold < 40ms)
  const tight = checkAudioVideoSync(1015000, 1000000);
  assert.equal(tight.inSync, true);
  assert.equal(tight.driftMs, 15);

  // 100ms drift (excessive)
  const unsynced = checkAudioVideoSync(1100000, 1000000);
  assert.equal(unsynced.inSync, false);
  assert.equal(unsynced.driftMs, 100);
});

test('State machine transitions follow valid pipeline stages', () => {
  let state = transitionRecordingState('IDLE', 'START');
  assert.equal(state, 'INITIALIZING');

  state = transitionRecordingState(state, 'INITIALIZED');
  assert.equal(state, 'RECORDING');

  // Duplicate START during RECORDING is ignored
  const noop = transitionRecordingState(state, 'START');
  assert.equal(noop, 'RECORDING');

  state = transitionRecordingState(state, 'STOP');
  assert.equal(state, 'STOPPING');

  state = transitionRecordingState(state, 'MUX_DONE');
  assert.equal(state, 'FINALIZING');

  state = transitionRecordingState(state, 'MUX_DONE');
  assert.equal(state, 'COMPLETED');

  state = transitionRecordingState(state, 'RESET');
  assert.equal(state, 'IDLE');
});
