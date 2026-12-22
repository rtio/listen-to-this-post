import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { loadDspVoice } from '../../blocks/player/dsp-voice';

const OPTIONS = { assetBase: 'https://example.test/build/sanotts/', voiceDir: 'https://example.test/voices/heartnano-dsp/' };
const META = { runtime: 'nano_dsp_js', sample_rate: 24000, front: 'front_q8.data', front_bytes: 3, dsp: 'dsp_decoder_f32.data', dsp_bytes: 2 };

let files;
let g2p;
let created;

// The three scripts are already on the page, so nothing is added to the document.
beforeEach( () => {
	files = {
		'meta.json': () => new Response( JSON.stringify( META ) ),
		'front_q8.data': () => new Response( new Uint8Array( 3 ) ),
		'dsp_decoder_f32.data': () => new Response( new Uint8Array( 2 ) ),
	};
	globalThis.fetch = vi.fn( async ( url ) => {
		const name = url.split( '/' ).pop();
		expect( url ).toBe( OPTIONS.voiceDir + name );
		return files[ name ]();
	} );
	g2p = { _snt_g2p_init: vi.fn( () => 0 ) };
	created = {};
	globalThis.SaanoG2P = vi.fn( async ( options ) => {
		created.located = options.locateFile( 'snt_g2p.data' );
		return g2p;
	} );
	globalThis.SaanoTrellisFrontend = {
		createFrontend: vi.fn( () => ( { textToIds: ( text ) => ( { ids: Array.from( text, ( ch ) => ch.codePointAt( 0 ) ) } ) } ) ),
	};
	globalThis.SaanoNanoDsp = {
		createVoice: vi.fn( ( parts ) => {
			created.parts = parts;
			return { synthesize: ( ids ) => ( { pcm: Float32Array.from( ids ), sampleRate: 24000 } ) };
		} ),
	};
} );
afterEach( () => {
	delete globalThis.fetch;
	delete globalThis.SaanoG2P;
	delete globalThis.SaanoTrellisFrontend;
	delete globalThis.SaanoNanoDsp;
} );

test( 'loads the voice files and the phonemizer data from the given folders and speaks', async () => {
	const voice = await loadDspVoice( OPTIONS );
	expect( created.located ).toBe( OPTIONS.assetBase + 'snt_g2p.data' );
	expect( globalThis.SaanoTrellisFrontend.createFrontend ).toHaveBeenCalledWith( { module: g2p } );
	expect( created.parts.meta ).toEqual( META );
	expect( created.parts.front ).toHaveLength( 3 );
	expect( created.parts.dsp ).toHaveLength( 2 );
	expect( voice.sampleRate ).toBe( 24000 );
	const chunk = voice.synthesize( 'Hi' );
	expect( Array.from( chunk.samples ) ).toEqual( [ 72, 105 ] );
	expect( chunk.sampleRate ).toBe( 24000 );
} );

test( 'a missing meta.json rejects', async () => {
	files[ 'meta.json' ] = () => new Response( '', { status: 404 } );
	await expect( loadDspVoice( OPTIONS ) ).rejects.toThrow( '404' );
} );

test( 'a voice for another runtime rejects before any file is fetched', async () => {
	files[ 'meta.json' ] = () => new Response( JSON.stringify( { ...META, runtime: 'snt_nano' } ) );
	await expect( loadDspVoice( OPTIONS ) ).rejects.toThrow( 'snt_nano' );
	expect( globalThis.fetch ).toHaveBeenCalledTimes( 1 );
} );

test( 'a weight file with the wrong size rejects', async () => {
	files[ 'front_q8.data' ] = () => new Response( new Uint8Array( 1 ) );
	await expect( loadDspVoice( OPTIONS ) ).rejects.toThrow( 'meta.json says 3' );
} );

test( 'a weight file that is not found rejects', async () => {
	files[ 'dsp_decoder_f32.data' ] = () => new Response( '', { status: 404 } );
	await expect( loadDspVoice( OPTIONS ) ).rejects.toThrow( '404' );
} );

test( 'a phonemizer that does not start rejects', async () => {
	g2p._snt_g2p_init.mockReturnValue( -1 );
	await expect( loadDspVoice( OPTIONS ) ).rejects.toThrow( 'did not start' );
} );
