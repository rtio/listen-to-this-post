import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createEngine, speakInPieces } from '../../blocks/player/engine';

const RATE = 24000;

function frontendError( kind ) {
	const error = new Error( kind );
	error.name = 'TrellisFrontendError';
	error.kind = kind;
	return error;
}

// A stand-in for the runtime's synthesize: refuses text longer than `limit` characters the way the
// voice refuses too many phoneme tokens, refuses text with no letter or digit as "empty", and
// otherwise returns one sample per character holding its char code, so the joined output can be
// read back as text.
function fakeSynthesize( limit ) {
	return vi.fn( async ( text ) => {
		if ( ! /[\p{L}\p{N}]/u.test( text ) ) {
			throw frontendError( 'empty' );
		}
		if ( text.length > limit ) {
			throw frontendError( 'too_long' );
		}
		return { samples: Float32Array.from( text, ( ch ) => ch.codePointAt( 0 ) ), sampleRate: RATE };
	} );
}

const spoken = ( chunk ) =>
	String.fromCodePoint( ...Array.from( chunk.samples ).filter( ( value ) => value !== 0 ) );

test( 'text the voice accepts is synthesized once, unchanged', async () => {
	const raw = fakeSynthesize( 100 );
	const chunk = await speakInPieces( raw, RATE )( 'Hello there.' );
	expect( raw ).toHaveBeenCalledTimes( 1 );
	expect( raw ).toHaveBeenCalledWith( 'Hello there.' );
	expect( spoken( chunk ) ).toBe( 'Hello there.' );
	expect( chunk.sampleRate ).toBe( RATE );
} );

test( 'too long: split at the space nearest the middle, halves in order, samples joined', async () => {
	const raw = fakeSynthesize( 10 );
	const chunk = await speakInPieces( raw, RATE )( 'one two three four' );
	expect( raw.mock.calls.map( ( call ) => call[ 0 ] ) ).toEqual( [ 'one two three four', 'one two', 'three four' ] );
	expect( spoken( chunk ) ).toBe( 'one twothree four' );
	expect( chunk.samples.length ).toBe( 'one two'.length + 'three four'.length );
} );

test( 'too long: splits again until every piece is accepted', async () => {
	const raw = fakeSynthesize( 6 );
	const text = 'aa bb cc dd ee ff gg hh';
	const chunk = await speakInPieces( raw, RATE )( text );
	expect( spoken( chunk ).replace( / /g, '' ) ).toBe( text.replace( / /g, '' ) );
	expect( raw.mock.calls.length ).toBeGreaterThan( 3 );
	for ( const [ piece ] of raw.mock.calls.slice( 1 ) ) {
		expect( piece ).not.toMatch( /^\s|\s$/ );
	}
} );

test( 'too long: the event loop runs between the two halves', async () => {
	const order = [];
	const raw = vi.fn( async ( text ) => {
		if ( text.length > 10 ) {
			throw frontendError( 'too_long' );
		}
		order.push( 'synth ' + text );
		if ( text === 'one two' ) {
			setTimeout( () => order.push( 'timer' ), 0 );
		}
		return { samples: new Float32Array( text.length ), sampleRate: RATE };
	} );
	await speakInPieces( raw, RATE )( 'one two three four' );
	expect( order ).toEqual( [ 'synth one two', 'timer', 'synth three four' ] );
} );

test( 'too long without a space: split at the middle', async () => {
	const raw = fakeSynthesize( 4 );
	const chunk = await speakInPieces( raw, RATE )( 'abcdefghij' );
	expect( raw.mock.calls.map( ( call ) => call[ 0 ] ) ).toEqual( [ 'abcdefghij', 'abcde', 'ab', 'cde', 'fghij', 'fg', 'hij' ] );
	expect( spoken( chunk ) ).toBe( 'abcdefghij' );
} );

test( 'empty: a symbol-only sentence becomes 0.15 s of silence at the voice rate', async () => {
	const raw = fakeSynthesize( 100 );
	const chunk = await speakInPieces( raw, RATE )( '…' );
	expect( chunk.sampleRate ).toBe( RATE );
	expect( chunk.samples.length ).toBe( Math.round( RATE * 0.15 ) );
	expect( chunk.samples.every( ( value ) => value === 0 ) ).toBe( true );
} );

test( 'an empty piece inside a split sentence becomes silence between the spoken pieces', async () => {
	const raw = fakeSynthesize( 4 );
	const chunk = await speakInPieces( raw, RATE )( 'one … two' );
	expect( spoken( chunk ) ).toBe( 'onetwo' );
	expect( chunk.samples.length ).toBe( 'one'.length + Math.round( RATE * 0.15 ) + 'two'.length );
} );

test( 'a voice that refuses everything ends in silence instead of looping forever', async () => {
	const raw = vi.fn( async () => {
		throw frontendError( 'too_long' );
	} );
	const text = 'abc def ghi jkl';
	const chunk = await speakInPieces( raw, RATE )( text );
	expect( chunk.samples.every( ( value ) => value === 0 ) ).toBe( true );
	expect( chunk.samples.length ).toBeGreaterThan( 0 );
	// Every call works on a strictly shorter piece, so the calls are bounded by the text length.
	expect( raw.mock.calls.length ).toBeLessThan( 2 * text.length );
} );

test( 'any other error is passed on unchanged', async () => {
	const boom = new Error( 'nano synthesis failed' );
	const raw = vi.fn( async () => {
		throw boom;
	} );
	await expect( speakInPieces( raw, RATE )( 'Hello.' ) ).rejects.toBe( boom );
} );

// A stand-in for the voice loader: resolves with a voice that returns one silent sample per character.
function fakeLoader( load ) {
	const voice = {
		sampleRate: RATE,
		synthesize: vi.fn( ( text ) => ( { samples: new Float32Array( text.length ), sampleRate: RATE } ) ),
	};
	return { voice, loadVoice: vi.fn( load || ( async () => voice ) ) };
}

const OPTIONS = { assetBase: 'https://example.test/build/sanotts/', voice: 'heartnano-dsp', voiceBase: 'https://example.test/' };

test.each( [
	[ 'assetBase', '' ],
	[ 'assetBase', undefined ],
	[ 'voiceBase', '' ],
	[ 'voiceBase', undefined ],
] )( 'createEngine rejects without loading when %s is %j', async ( name, value ) => {
	const loader = fakeLoader();
	const promise = createEngine( { ...OPTIONS, [ name ]: value }, loader.loadVoice );
	await expect( promise ).rejects.toMatchObject( { code: 'engine' } );
	expect( loader.loadVoice ).not.toHaveBeenCalled();
} );

test( 'createEngine loads the voice from the given addresses only', async () => {
	const loader = fakeLoader();
	const engine = await createEngine( OPTIONS, loader.loadVoice );
	expect( loader.loadVoice ).toHaveBeenCalledWith( {
		assetBase: OPTIONS.assetBase,
		voiceDir: 'https://example.test/voices/heartnano-dsp/',
	} );
	const chunk = await engine.synthesize( 'Hi.' );
	expect( loader.voice.synthesize ).toHaveBeenCalledWith( 'Hi.' );
	expect( chunk.sampleRate ).toBe( RATE );
} );

test( 'a voice that cannot be loaded rejects with the engine code', async () => {
	const missing = new Error( 'heartnano_dsp.js did not load.' );
	const promise = createEngine( OPTIONS, async () => {
		throw missing;
	} );
	await expect( promise ).rejects.toMatchObject( { code: 'engine', cause: missing } );
} );

test( 'a voice that returns no samples for unspeakable text gives silence', async () => {
	const speak = speakInPieces( async () => ( { samples: new Float32Array( 0 ), sampleRate: RATE } ), RATE );
	const chunk = await speak( '…' );
	expect( chunk.samples.length ).toBeGreaterThan( 0 );
	expect( chunk.sampleRate ).toBe( RATE );
} );

test( 'a sentence the voice refuses as too long is spoken in pieces', async () => {
	const loader = fakeLoader();
	loader.voice.synthesize.mockImplementation( ( text ) => {
		if ( text.length > 10 ) {
			throw frontendError( 'too_long' );
		}
		return { samples: new Float32Array( text.length ), sampleRate: RATE };
	} );
	const engine = await createEngine( OPTIONS, loader.loadVoice );
	const chunk = await engine.synthesize( 'one two three four' );
	expect( chunk.samples.length ).toBeGreaterThan( 0 );
	expect( loader.voice.synthesize.mock.calls.length ).toBeGreaterThan( 1 );
} );

test( 'a synthesis failure rejects with the engine code', async () => {
	const loader = fakeLoader();
	const engine = await createEngine( OPTIONS, loader.loadVoice );
	loader.voice.synthesize.mockImplementationOnce( () => {
		throw new Error( 'synthesis failed' );
	} );
	await expect( engine.synthesize( 'Hi.' ) ).rejects.toMatchObject( { code: 'engine' } );
} );

describe( 'a lost data file', () => {
	// Node has no window events: give globalThis an EventTarget for these tests.
	let target;
	beforeEach( () => {
		target = new EventTarget();
		globalThis.addEventListener = vi.fn( target.addEventListener.bind( target ) );
		globalThis.removeEventListener = vi.fn( target.removeEventListener.bind( target ) );
	} );
	afterEach( () => {
		delete globalThis.addEventListener;
		delete globalThis.removeEventListener;
	} );

	const LOST = 'https://example.test/build/sanotts/snt_g2p.data';
	const never = () => new Promise( () => {} );

	function unhandled( reason ) {
		const event = new Event( 'unhandledrejection', { cancelable: true } );
		event.reason = reason;
		target.dispatchEvent( event );
		return event;
	}

	test( 'a load that hangs after the data file fails rejects instead', async () => {
		const loader = fakeLoader( never );
		const promise = createEngine( OPTIONS, loader.loadVoice );
		await vi.waitFor( () => expect( loader.loadVoice ).toHaveBeenCalled() );
		const event = unhandled( new Error( 'Network Error: ' + LOST ) );
		await expect( promise ).rejects.toMatchObject( { code: 'engine' } );
		expect( event.defaultPrevented ).toBe( true );
		expect( globalThis.removeEventListener ).toHaveBeenCalledWith( 'unhandledrejection', expect.any( Function ) );
	} );

	test( 'a lost data file reported as an uncaught error also rejects the load', async () => {
		const loader = fakeLoader( never );
		const promise = createEngine( OPTIONS, loader.loadVoice );
		await vi.waitFor( () => expect( loader.loadVoice ).toHaveBeenCalled() );
		const event = new Event( 'error', { cancelable: true } );
		event.error = new Error( 'NetworkError for: ' + LOST );
		event.message = 'Uncaught Error: ' + event.error.message;
		target.dispatchEvent( event );
		await expect( promise ).rejects.toMatchObject( { code: 'engine' } );
		expect( globalThis.removeEventListener ).toHaveBeenCalledWith( 'error', expect.any( Function ) );
	} );

	test( 'an earlier load\'s lost data file does not fail a later load', async () => {
		const lostEarlier = new Error( 'Network Error: ' + LOST );
		const first = createEngine( OPTIONS, fakeLoader( never ).loadVoice );
		await vi.waitFor( () => expect( globalThis.addEventListener ).toHaveBeenCalledWith( 'unhandledrejection', expect.any( Function ) ) );
		unhandled( lostEarlier );
		await expect( first ).rejects.toMatchObject( { code: 'engine' } );

		let finish;
		const loader = fakeLoader( () => new Promise( ( resolve ) => {
			finish = resolve;
		} ) );
		const second = createEngine( OPTIONS, loader.loadVoice );
		await vi.waitFor( () => expect( loader.loadVoice ).toHaveBeenCalled() );
		// The phonemizer reports the same lost download again, after the first load has failed.
		expect( unhandled( lostEarlier ).defaultPrevented ).toBe( true );
		finish( loader.voice );
		await expect( second ).resolves.toHaveProperty( 'synthesize' );
	} );

	test( 'an unrelated unhandled rejection is left alone', async () => {
		let finish;
		const loader = fakeLoader( () => new Promise( ( resolve ) => {
			finish = resolve;
		} ) );
		const promise = createEngine( OPTIONS, loader.loadVoice );
		await vi.waitFor( () => expect( loader.loadVoice ).toHaveBeenCalled() );
		const event = unhandled( new Error( 'something else' ) );
		expect( event.defaultPrevented ).toBe( false );
		finish( loader.voice );
		await expect( promise ).resolves.toHaveProperty( 'synthesize' );
	} );
} );
