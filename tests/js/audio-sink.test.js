import { expect, test, vi } from 'vitest';
import { createAudioSink } from '../../blocks/player/audio-sink';

function fakeContext() {
	const sources = [];
	const context = {
		sources,
		buffers: [],
		destination: {},
		createBuffer: vi.fn( ( channels, length, sampleRate ) => {
			const data = new Float32Array( length );
			const buffer = { length, sampleRate, copyToChannel: vi.fn(), getChannelData: () => data };
			context.buffers.push( buffer );
			return buffer;
		} ),
		createBufferSource: vi.fn( () => {
			const source = {
				connect: vi.fn(),
				start: vi.fn(),
				stop: vi.fn(),
				onended: null,
			};
			sources.push( source );
			return source;
		} ),
		suspend: vi.fn( () => Promise.resolve() ),
		resume: vi.fn( () => Promise.resolve() ),
	};
	return context;
}

const chunk = ( sampleRate = 24000 ) => ( { samples: new Float32Array( 100 ), sampleRate } );

test( 'play resolves when the source ends', async () => {
	const context = fakeContext();
	const sink = createAudioSink( context );
	let resolved = false;
	const promise = sink.play( chunk() ).then( () => {
		resolved = true;
	} );
	await Promise.resolve();
	expect( context.sources[ 0 ].start ).toHaveBeenCalledTimes( 1 );
	expect( resolved ).toBe( false );
	context.sources[ 0 ].onended();
	await promise;
	expect( resolved ).toBe( true );
} );

test( 'pause suspends the context', () => {
	const context = fakeContext();
	createAudioSink( context ).pause();
	expect( context.suspend ).toHaveBeenCalledTimes( 1 );
} );

test( 'resume resumes the context', () => {
	const context = fakeContext();
	createAudioSink( context ).resume();
	expect( context.resume ).toHaveBeenCalledTimes( 1 );
} );

test( 'stop stops the current source and settles the pending play', async () => {
	const context = fakeContext();
	const sink = createAudioSink( context );
	const promise = sink.play( chunk() );
	sink.stop();
	expect( context.sources[ 0 ].stop ).toHaveBeenCalledTimes( 1 );
	await expect( promise ).resolves.toBeUndefined();
} );

test( 'a chunk at 22,050 Hz makes a buffer at 22,050 Hz', () => {
	const context = fakeContext();
	createAudioSink( context ).play( chunk( 22050 ) );
	expect( context.createBuffer ).toHaveBeenCalledWith( 1, 100, 22050 );
	expect( context.buffers[ 0 ].sampleRate ).toBe( 22050 );
} );
