import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_TIMINGS } from '../types/show';
import {
  confirmSongStarted,
  advanceClock,
  buildScaledCurve,
  createInitialEngineState,
  dbToGain,
  evaluateRamp,
  finishJingle,
  markCalledSilently,
  nextBackgroundTrack,
  repeatCurrentSong,
  returnToBackground,
  startShow,
  stopSongToBackground,
  syncBgDeckAfterAutoAdvance,
  triggerJingle,
  triggerPanic,
  triggerSong,
  undoLastCalled,
  unmarkCalledNumber,
} from './stateMachine';

test('a pending playback leaves history intact until the active deck starts', () => {
  const ready = startShow(createInitialEngineState(), 1, DEFAULT_TIMINGS).state;
  const pending = triggerSong(ready, {
    songNumber: 47,
    now: 3,
    timings: DEFAULT_TIMINGS,
    bgPauseMode: 'pause',
    isValidSong: true,
    deferCall: true,
  }).state;
  assert.deepEqual(pending.calledOrder, []);
  assert.equal(pending.lastCalledNumber, null);
  assert.equal(confirmSongStarted(pending, 12).state, pending);

  const confirmed = confirmSongStarted(pending, 47, '2026-12-01T00:00:00Z').state;
  assert.deepEqual(confirmed.calledOrder, [{ n: 47, calledAt: '2026-12-01T00:00:00Z' }]);
  assert.equal(confirmed.lastCalledNumber, 47);
  assert.equal(confirmSongStarted(confirmed, 47).state, confirmed);
});

test('scaled equal-power curve starts exactly at startVal and ends at endVal (zero click jump)', () => {
  const curveOut = buildScaledCurve(0.42, 0, 'equal-power-out', 128);
  assert.ok(Math.abs(curveOut[0] - 0.42) < 1e-6);
  assert.equal(curveOut[127], 0);
  // Midpoint should be above linear 0.21 (equal power ~ 0.42 * cos(pi/4) = 0.297)
  assert.ok(curveOut[64] > 0.28 && curveOut[64] < 0.31);

  const curveIn = buildScaledCurve(0.25, 1.0, 'equal-power-in', 64);
  assert.equal(curveIn[0], 0.25);
  assert.equal(curveIn[63], 1.0);
});

test('full core workflow: locked -> background -> song -> song crossfade -> Ctrl+Z -> Space -> Panic -> B', () => {
  let st = createInitialEngineState();
  assert.equal(st.phase, 'locked');

  // Cannot play while locked
  const lockedTry = triggerSong(st, {
    songNumber: 47,
    now: 0,
    timings: DEFAULT_TIMINGS,
    bgPauseMode: 'pause',
    isValidSong: true,
  });
  assert.equal(lockedTry.notice?.code, 'LOCKED');

  // Start show -> background
  const started = startShow(st, 1.0, DEFAULT_TIMINGS);
  st = started.state;
  assert.equal(st.phase, 'background');
  assert.equal(st.bgPaused, false);

  // Trigger song #47
  const play47 = triggerSong(st, {
    songNumber: 47,
    now: 5.0,
    timings: DEFAULT_TIMINGS,
    bgPauseMode: 'pause',
    isValidSong: true,
  });
  st = play47.state;
  assert.equal(st.phase, 'song');
  assert.equal(st.activeSongNumber, 47);
  assert.equal(st.activeSongDeck, 'A');
  assert.deepEqual(
    st.calledOrder.map((c) => c.n),
    [47],
  );
  assert.ok(play47.commands.some((c) => c.type === 'FADE_BG_BUS' && c.pauseWhenDone));
  assert.ok(play47.commands.some((c) => c.type === 'START_SONG' && c.deck === 'A' && c.startAt === 5.3));

  // Wrong number correction -> trigger song #12 immediately (song -> song crossfade, NO bg fade-in!)
  const play12 = triggerSong(st, {
    songNumber: 12,
    now: 6.0,
    timings: DEFAULT_TIMINGS,
    bgPauseMode: 'pause',
    isValidSong: true,
  });
  st = play12.state;
  assert.equal(st.phase, 'song');
  assert.equal(st.activeSongNumber, 12);
  assert.equal(st.activeSongDeck, 'B');
  assert.equal(
    play12.commands.some((c) => c.type === 'START_BG'),
    false,
    'Background must never resurface during song -> song crossfade',
  );
  assert.ok(play12.commands.some((c) => c.type === 'FADE_SONG_DECK' && c.deck === 'A' && c.pauseWhenDone));
  assert.ok(play12.commands.some((c) => c.type === 'START_SONG' && c.deck === 'B' && c.isCrossfade));

  // Ctrl+Z un-strikes last barrel (#12) without touching audio
  const undone = undoLastCalled(st);
  st = undone.state;
  assert.equal(undone.commands.length, 0);
  assert.equal(st.phase, 'song');
  assert.equal(st.activeSongNumber, 12);
  assert.deepEqual(
    st.calledOrder.map((c) => c.n),
    [47],
  );

  // Repeat already-called #47 requires confirmation first, plays on second trigger without duplicating calledOrder
  const repeatWarn = triggerSong(st, {
    songNumber: 47,
    now: 8.0,
    timings: DEFAULT_TIMINGS,
    bgPauseMode: 'pause',
    isValidSong: true,
  });
  assert.equal(repeatWarn.notice?.code, 'REPEAT_CONFIRM');
  assert.equal(repeatWarn.commands.length, 0);

  const repeatConfirm = triggerSong(repeatWarn.state, {
    songNumber: 47,
    now: 8.4,
    timings: DEFAULT_TIMINGS,
    bgPauseMode: 'pause',
    isValidSong: true,
  });
  st = repeatConfirm.state;
  assert.equal(st.activeSongNumber, 47);
  assert.deepEqual(
    st.calledOrder.map((c) => c.n),
    [47],
  );

  // Space -> stop song & return to background
  const stopped = stopSongToBackground(st, 12.0, DEFAULT_TIMINGS, 'pause');
  st = stopped.state;
  assert.equal(st.phase, 'background');
  assert.equal(st.activeSongNumber, null);
  assert.ok(stopped.commands.some((c) => c.type === 'START_BG' && c.startAt === 12.5));

  // Panic -> silence; second Panic mid-fade -> immediate hard mute
  const panic1 = triggerPanic(st, 15.0, DEFAULT_TIMINGS);
  st = panic1.state;
  assert.equal(st.phase, 'silence');
  assert.equal(st.panicActive, true);

  const panic2 = triggerPanic(st, 15.3, DEFAULT_TIMINGS);
  st = panic2.state;
  assert.equal(panic2.notice?.code, 'HARD_PANIC');
  assert.ok(panic2.commands.some((c) => c.type === 'HARD_MUTE_ALL'));

  // B -> back to background
  const back = returnToBackground(st, 16.0, DEFAULT_TIMINGS, 'pause');
  st = back.state;
  assert.equal(st.phase, 'background');
  assert.equal(st.bgPaused, false);
});

test('overlapping jingles ref-count ducking and solo cleanly without altering playback phase', () => {
  let st = startShow(createInitialEngineState(), 0, DEFAULT_TIMINGS).state;
  st = triggerSong(st, {
    songNumber: 10,
    now: 2,
    timings: DEFAULT_TIMINGS,
    bgPauseMode: 'pause',
    isValidSong: true,
  }).state;

  // Fire duck jingle 1 (duration 3s)
  const j1 = triggerJingle(st, {
    instanceId: 'i1',
    jingleId: 'j1',
    mode: 'duck',
    durationSec: 3,
    now: 5,
    timings: DEFAULT_TIMINGS,
  });
  st = j1.state;
  assert.equal(st.phase, 'song');
  assert.ok(Math.abs(st.duckRamp.targetVal - dbToGain(-12)) < 0.001);

  // Fire overlapping solo jingle 2 (duration 2s)
  const j2 = triggerJingle(st, {
    instanceId: 'i2',
    jingleId: 'j3',
    mode: 'solo',
    durationSec: 2,
    now: 5.5,
    timings: DEFAULT_TIMINGS,
  });
  st = j2.state;
  assert.equal(st.duckRamp.targetVal, 0);

  // When solo jingle finishes at 7.5s, duck jingle 1 is still active until 8.0s -> returns to -12 dB, NOT 1.0!
  const f2 = finishJingle(st, 'i2', 7.5, DEFAULT_TIMINGS);
  st = f2.state;
  assert.ok(Math.abs(st.duckRamp.targetVal - dbToGain(-12)) < 0.001);

  // When duck jingle 1 finishes at 8.0s -> returns cleanly to 1.0
  const f1 = finishJingle(st, 'i1', 8.0, DEFAULT_TIMINGS);
  st = f1.state;
  assert.equal(st.duckRamp.targetVal, 1);
  assert.equal(st.phase, 'song');
});

test('50-command rapid stress test (100-500ms intervals): zero stuck states and zero silent playing decks', () => {
  let st = startShow(createInitialEngineState(), 0, DEFAULT_TIMINGS).state;
  let clock = 1.0;

  // Deterministic pseudo-random generator
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 50; i++) {
    clock += 0.1 + rand() * 0.4; // 100..500ms
    const action = Math.floor(rand() * 6);

    if (action === 0 || action === 1) {
      const n = 1 + Math.floor(rand() * 90);
      st = triggerSong(st, {
        songNumber: n,
        now: clock,
        timings: DEFAULT_TIMINGS,
        bgPauseMode: 'pause',
        forceRepeat: true,
        isValidSong: true,
      }).state;
    } else if (action === 2) {
      st = stopSongToBackground(st, clock, DEFAULT_TIMINGS, 'pause').state;
    } else if (action === 3) {
      st = triggerJingle(st, {
        instanceId: `j-${i}`,
        jingleId: 'j1',
        mode: i % 2 === 0 ? 'duck' : 'cut',
        durationSec: 1.2,
        now: clock,
        timings: DEFAULT_TIMINGS,
      }).state;
    } else if (action === 4) {
      st = triggerPanic(st, clock, DEFAULT_TIMINGS).state;
    } else {
      st =
        st.phase === 'song'
          ? repeatCurrentSong(st, clock, DEFAULT_TIMINGS, 'pause').state
          : returnToBackground(st, clock, DEFAULT_TIMINGS, 'pause').state;
    }

    assert.ok(['background', 'song', 'silence'].includes(st.phase));
  }

  // Advance clock well past all fade durations and verify no deck is stuck playing in silence
  clock += 5.0;
  st = advanceClock(st, clock, DEFAULT_TIMINGS).state;

  for (const id of ['A', 'B'] as const) {
    const deck = st.songDecks[id];
    const gain = evaluateRamp(deck.fadeRamp, clock);
    if (deck.playing) {
      assert.ok(gain > 0.5, `Deck ${id} should not remain playing at silent gain (${gain})`);
      assert.equal(st.phase, 'song');
      assert.equal(st.activeSongDeck, id);
    } else {
      assert.equal(deck.pauseAt, null);
    }
  }
  assert.equal(st.activeJingles.length, 0);
  assert.equal(evaluateRamp(st.duckRamp, clock), 1);
});

test('individual barrel unmark/mark silently and BG deck sync in silence', () => {
  let st = startShow(createInitialEngineState(), 0, DEFAULT_TIMINGS).state;
  st = markCalledSilently(st, 15, '2026-11-30T10:00:00Z').state;
  st = markCalledSilently(st, 42, '2026-11-30T10:01:00Z').state;
  st = markCalledSilently(st, 77, '2026-11-30T10:02:00Z').state;
  assert.deepEqual(
    st.calledOrder.map((c) => c.n),
    [15, 42, 77],
  );
  assert.equal(st.lastCalledNumber, 77);
  assert.equal(st.phase, 'background');

  // Unmark middle barrel #42 without touching audio
  const unmarked = unmarkCalledNumber(st, 42);
  st = unmarked.state;
  assert.equal(unmarked.commands.length, 0);
  assert.deepEqual(
    st.calledOrder.map((c) => c.n),
    [15, 77],
  );
  assert.equal(st.lastCalledNumber, 77);

  // Unmark latest barrel #77 updates lastCalledNumber to #15
  st = unmarkCalledNumber(st, 77).state;
  assert.equal(st.lastCalledNumber, 15);

  // Pressing N during silence (PANIC) must NOT emit playAudio=true
  st = triggerPanic(st, 5.0, DEFAULT_TIMINGS).state;
  const nextBgInSilence = nextBackgroundTrack(st, 6.5, DEFAULT_TIMINGS);
  assert.equal(nextBgInSilence.state.phase, 'silence');
  assert.ok(nextBgInSilence.commands.every((c) => c.type !== 'NEXT_BG_TRACK' || c.playAudio === false));

  // Auto-advance sync aligns activeBgDeck cleanly
  const synced = syncBgDeckAfterAutoAdvance(nextBgInSilence.state, 'A');
  assert.equal(synced.activeBgDeck, 'A');
});
