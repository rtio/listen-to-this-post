import { expect, test, vi } from 'vitest';
import { createSentenceQueue } from '../../blocks/player/sentence-queue';

const S = [ 's0', 's1', 's2', 's3', 's4', 's5' ];

function deferred() {
	const d = {};
	d.promise = new Promise( ( resolve, reject ) => {
		d.resolve = resolve;
		d.reject = reject;
	} );
	return d;
}

const tick = () => new Promise( ( resolve ) => setTimeout( resolve, 0 ) );
// Lets promise continuations and the queue's setTimeout( 0 ) yield run.
async function settle() {
	for ( let i = 0; i < 3; i++ ) {
		await tick();
	}
}

// Every synthesize call waits for the test to finish it by hand.
function fakeSynth() {
	const calls = [];
	let running = 0;
	const synth = {
		calls,
		maxRunning: 0,
		fn: vi.fn( ( sentence ) => {
			const d = deferred();
			running++;
			synth.maxRunning = Math.max( synth.maxRunning, running );
			calls.push( { sentence, d } );
			return d.promise.finally( () => running-- );
		} ),
		sentences: () => calls.map( ( c ) => c.sentence ),
		finish: async ( sentence ) => {
			const call = calls.find( ( c ) => c.sentence === sentence );
			call.d.resolve( {
				sentence,
				samples: new Float32Array( 1 ),
				sampleRate: 22050,
			} );
			await settle();
		},
		fail: async ( sentence, error ) => {
			calls.find( ( c ) => c.sentence === sentence ).d.reject( error );
			await settle();
		},
	};
	return synth;
}

// Every sink.play call waits for the test to end the chunk by hand.
function fakeSink() {
	const plays = [];
	const sink = {
		plays,
		play: vi.fn( ( chunk ) => {
			const d = deferred();
			plays.push( { chunk, d } );
			return d.promise;
		} ),
		pause: vi.fn(),
		resume: vi.fn(),
		stop: vi.fn(),
		sentences: () => plays.map( ( p ) => p.chunk.sentence ),
		end: async ( sentence ) => {
			plays.find( ( p ) => p.chunk.sentence === sentence ).d.resolve();
			await settle();
		},
	};
	return sink;
}

function setup( options = {} ) {
	const synth = fakeSynth();
	const sink = fakeSink();
	const onProgress = vi.fn();
	const onState = vi.fn();
	const queue = createSentenceQueue( {
		sentences: S.slice( 0, 3 ),
		synthesize: synth.fn,
		sink,
		onProgress,
		onState,
		...options,
	} );
	return { synth, sink, onProgress, onState, queue };
}

// Plays every sentence of a three-sentence queue to the end.
async function playAll( { synth, sink, queue } ) {
	queue.play();
	await settle();
	for ( const s of S.slice( 0, 3 ) ) {
		await synth.finish( s );
		await sink.end( s );
	}
}

test( 'plays sentences in order', async () => {
	const t = setup();
	const done = t.queue.play();
	await settle();
	await t.synth.finish( 's0' );
	await t.synth.finish( 's1' );
	await t.synth.finish( 's2' );
	await t.sink.end( 's0' );
	await t.sink.end( 's1' );
	await t.sink.end( 's2' );
	await done;
	expect( t.sink.sentences() ).toEqual( [ 's0', 's1', 's2' ] );
	expect( t.queue.state ).toBe( 'ended' );
} );

test( 'never synthesizes more than lookahead sentences ahead of playback', async () => {
	const t = setup( { sentences: S, lookahead: 2 } );
	t.queue.play();
	await settle();
	await t.synth.finish( 's0' );
	await t.synth.finish( 's1' );
	await t.synth.finish( 's2' );
	await settle();
	// s0 is still playing: s1 and s2 are ready and nothing beyond s2 is asked for.
	expect( t.synth.sentences() ).toEqual( [ 's0', 's1', 's2' ] );
	await t.sink.end( 's0' );
	await settle();
	// s1 is playing now, so s3 may start, but not s4.
	expect( t.synth.sentences() ).toEqual( [ 's0', 's1', 's2', 's3' ] );
} );

test( 'synthesis calls never overlap', async () => {
	const t = setup( { sentences: S } );
	t.queue.play();
	await settle();
	await t.synth.finish( 's0' );
	await t.synth.finish( 's1' );
	await t.synth.finish( 's2' );
	expect( t.synth.maxRunning ).toBe( 1 );
} );

test( 'pause stops new synthesis and resume continues from the same sentence', async () => {
	const t = setup( { sentences: S } );
	t.queue.play();
	await settle();
	await t.synth.finish( 's0' );
	await t.synth.finish( 's1' );
	await t.sink.end( 's0' );
	// s1 is playing, s2 is in synthesis. Pause now.
	t.queue.pause();
	expect( t.sink.pause ).toHaveBeenCalledTimes( 1 );
	expect( t.queue.state ).toBe( 'paused' );
	await t.synth.finish( 's2' );
	await settle();
	// No call for s3 or later while paused, even though lookahead would allow s3.
	expect( t.synth.sentences() ).toEqual( [ 's0', 's1', 's2' ] );

	t.queue.play();
	expect( t.sink.resume ).toHaveBeenCalledTimes( 1 );
	expect( t.queue.state ).toBe( 'playing' );
	await settle();
	// Resuming does not replay s1 and synthesis picks up where it stopped.
	expect( t.sink.sentences() ).toEqual( [ 's0', 's1' ] );
	expect( t.synth.sentences() ).toEqual( [ 's0', 's1', 's2', 's3' ] );
	await t.sink.end( 's1' );
	await t.sink.end( 's2' );
	expect( t.sink.sentences() ).toEqual( [ 's0', 's1', 's2' ] );
} );

test( 'a chunk finished while paused is kept and not synthesized again', async () => {
	const t = setup();
	t.queue.play();
	await settle();
	t.queue.pause();
	await t.synth.finish( 's0' );
	await settle();
	// Paused with nothing playing: the finished chunk waits.
	expect( t.sink.play ).not.toHaveBeenCalled();
	expect( t.sink.pause ).not.toHaveBeenCalled();
	t.queue.play();
	await settle();
	expect( t.sink.sentences() ).toEqual( [ 's0' ] );
	expect( t.synth.sentences().filter( ( s ) => s === 's0' ) ).toHaveLength( 1 );
	expect( t.sink.resume ).not.toHaveBeenCalled();
} );

test( 'play called twice while loading starts one stream', async () => {
	const t = setup();
	t.queue.play();
	t.queue.play();
	await settle();
	expect( t.synth.sentences().filter( ( s ) => s === 's0' ) ).toHaveLength( 1 );
	await t.synth.finish( 's0' );
	expect( t.sink.sentences() ).toEqual( [ 's0' ] );
} );

test( 'play, pause, play before the first chunk resolves plays s0 once', async () => {
	const t = setup();
	t.queue.play();
	t.queue.pause();
	t.queue.play();
	await settle();
	expect( t.synth.sentences().filter( ( s ) => s === 's0' ) ).toHaveLength( 1 );
	await t.synth.finish( 's0' );
	await settle();
	expect( t.sink.sentences() ).toEqual( [ 's0' ] );
	expect( t.sink.play ).toHaveBeenCalledTimes( 1 );
} );

test( 'stop resets to the first sentence', async () => {
	const t = setup();
	t.queue.play();
	await settle();
	await t.synth.finish( 's0' );
	await t.synth.finish( 's1' );
	await t.sink.end( 's0' );
	t.queue.stop();
	expect( t.sink.stop ).toHaveBeenCalledTimes( 1 );
	expect( t.queue.state ).toBe( 'idle' );
	t.queue.play();
	await settle();
	// The stale sink.play for s1 never resolves; the new run starts at s0.
	await t.synth.finish( 's2' );
	const second = t.synth.calls.filter( ( c ) => c.sentence === 's0' )[ 1 ];
	second.d.resolve( { sentence: 's0', samples: new Float32Array( 1 ), sampleRate: 1 } );
	await settle();
	expect( t.sink.sentences() ).toEqual( [ 's0', 's1', 's0' ] );
} );

test( 'stop drops synthesized chunks and a stale synthesis does not run alongside the next one', async () => {
	const t = setup();
	t.queue.play();
	await settle();
	// s0 is in flight when the reader stops and plays again.
	t.queue.stop();
	t.queue.play();
	await settle();
	expect( t.synth.calls ).toHaveLength( 1 );
	// The stale call ends: its chunk is discarded and s0 is asked for again, alone.
	await t.synth.finish( 's0' );
	expect( t.sink.play ).not.toHaveBeenCalled();
	expect( t.synth.sentences() ).toEqual( [ 's0', 's0' ] );
	expect( t.synth.maxRunning ).toBe( 1 );
} );

test( 'stop works from every state and calls sink.stop', async () => {
	const t = setup();
	t.queue.stop();
	expect( t.sink.stop ).toHaveBeenCalledTimes( 1 );
	expect( t.queue.state ).toBe( 'idle' );
	t.queue.play();
	t.queue.pause();
	t.queue.stop();
	expect( t.sink.stop ).toHaveBeenCalledTimes( 2 );
	expect( t.queue.state ).toBe( 'idle' );
} );

test( 'play after the end starts from the first sentence', async () => {
	const t = setup();
	await playAll( t );
	expect( t.queue.state ).toBe( 'ended' );
	t.queue.play();
	await settle();
	expect( t.synth.sentences().slice( 3 ) ).toEqual( [ 's0' ] );
} );

test( 'pause does nothing when idle or ended', async () => {
	const t = setup();
	t.queue.pause();
	expect( t.queue.state ).toBe( 'idle' );
	await playAll( t );
	t.onState.mockClear();
	t.queue.pause();
	expect( t.queue.state ).toBe( 'ended' );
	expect( t.sink.pause ).not.toHaveBeenCalled();
	expect( t.onState ).not.toHaveBeenCalled();
} );

test( 'a synthesis error sets state error and stops the sink', async () => {
	const t = setup();
	const done = t.queue.play();
	await settle();
	const err = new Error( 'boom' );
	await t.synth.fail( 's0', err );
	await done;
	expect( t.queue.state ).toBe( 'error' );
	expect( t.onState ).toHaveBeenLastCalledWith( 'error', err );
	expect( t.sink.stop ).toHaveBeenCalledTimes( 1 );
	// No further synthesis after the error.
	expect( t.synth.calls ).toHaveLength( 1 );
} );

test( 'a sink.play error is handled like a synthesis error', async () => {
	const t = setup();
	const done = t.queue.play();
	await settle();
	await t.synth.finish( 's0' );
	const err = new Error( 'no audio' );
	t.sink.plays[ 0 ].d.reject( err );
	await settle();
	await done;
	expect( t.queue.state ).toBe( 'error' );
	expect( t.onState ).toHaveBeenLastCalledWith( 'error', err );
	expect( t.sink.stop ).toHaveBeenCalledTimes( 1 );
} );

test( 'reports progress after each sentence', async () => {
	const t = setup();
	await playAll( t );
	expect( t.onProgress.mock.calls ).toEqual( [ [ 1, 3 ], [ 2, 3 ], [ 3, 3 ] ] );
} );

test( 'yields to the event loop between synthesis calls', async () => {
	const order = [];
	const synth = fakeSynth();
	const fn = ( sentence ) => {
		order.push( 'synth ' + sentence );
		const promise = synth.fn( sentence );
		// Registered when the call finishes, so it is queued before the queue's own yield.
		promise.then( () => setTimeout( () => order.push( 'timer after ' + sentence ), 0 ) );
		return promise;
	};
	const queue = createSentenceQueue( {
		sentences: S.slice( 0, 3 ),
		synthesize: fn,
		sink: fakeSink(),
	} );
	queue.play();
	await settle();
	await synth.finish( 's0' );
	expect( order.slice( 0, 3 ) ).toEqual( [ 'synth s0', 'timer after s0', 'synth s1' ] );
} );

test( 'an empty sentence list ends at once without synthesizing', async () => {
	const t = setup( { sentences: [] } );
	await t.queue.play();
	expect( t.queue.state ).toBe( 'ended' );
	expect( t.synth.fn ).not.toHaveBeenCalled();
	expect( t.onState ).toHaveBeenCalledWith( 'ended' );
} );

test( 'onState fires once per change and state is readable', async () => {
	const t = setup();
	expect( t.queue.state ).toBe( 'idle' );
	t.queue.play();
	t.queue.play();
	expect( t.queue.state ).toBe( 'loading' );
	await settle();
	await t.synth.finish( 's0' );
	expect( t.queue.state ).toBe( 'playing' );
	await t.synth.finish( 's1' );
	await t.synth.finish( 's2' );
	await t.sink.end( 's0' );
	await t.sink.end( 's1' );
	await t.sink.end( 's2' );
	expect( t.onState.mock.calls ).toEqual( [ [ 'loading' ], [ 'playing' ], [ 'ended' ] ] );
} );

test( 'works without onProgress and onState', async () => {
	const synth = fakeSynth();
	const sink = fakeSink();
	const queue = createSentenceQueue( {
		sentences: [ 's0' ],
		synthesize: synth.fn,
		sink,
	} );
	const done = queue.play();
	await settle();
	await synth.finish( 's0' );
	await sink.end( 's0' );
	await done;
	expect( queue.state ).toBe( 'ended' );
} );

test( 'a sink.play that ends after stop changes nothing', async () => {
	const t = setup();
	t.queue.play();
	await settle();
	await t.synth.finish( 's0' );
	t.queue.stop();
	t.onState.mockClear();
	await t.sink.end( 's0' );
	expect( t.onProgress ).not.toHaveBeenCalled();
	expect( t.onState ).not.toHaveBeenCalled();
	expect( t.queue.state ).toBe( 'idle' );
} );

test( 'a synthesis that fails after stop is ignored', async () => {
	const t = setup();
	t.queue.play();
	await settle();
	t.queue.stop();
	await t.synth.fail( 's0', new Error( 'late' ) );
	expect( t.queue.state ).toBe( 'idle' );
	expect( t.onState ).not.toHaveBeenCalledWith( 'error', expect.anything() );
	expect( t.sink.stop ).toHaveBeenCalledTimes( 1 );
} );
