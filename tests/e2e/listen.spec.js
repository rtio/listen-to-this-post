const { execFileSync } = require( 'node:child_process' );
const { test, expect } = require( '@wordpress/e2e-test-utils-playwright' );

const BODY = '<!-- wp:paragraph --><p>First sentence here. Second sentence follows. Third one ends it.</p><!-- /wp:paragraph -->';

// Counts every AudioBufferSourceNode.start() call (one per spoken sentence) and tracks how many
// sources are sounding right now: a source stops sounding on stop() or on its ended event.
async function countStarts( page ) {
	await page.addInitScript( () => {
		window.__lttpStarts = 0;
		window.__lttpActive = 0;
		window.__lttpMaxActive = 0;
		const start = AudioBufferSourceNode.prototype.start;
		const stop = AudioBufferSourceNode.prototype.stop;
		function silence( source ) {
			if ( source.__lttpLive ) {
				source.__lttpLive = false;
				window.__lttpActive--;
			}
		}
		// The player's own onended handler starts the next sentence in a microtask that runs before
		// a later listener, so silence the source first: wrap the handler.
		const proto = AudioScheduledSourceNode.prototype;
		const onended = Object.getOwnPropertyDescriptor( proto, 'onended' );
		Object.defineProperty( proto, 'onended', {
			get: onended.get,
			set( handler ) {
				onended.set.call(
					this,
					handler &&
						( ( event ) => {
							silence( this );
							return handler.call( this, event );
						} )
				);
			},
		} );
		AudioBufferSourceNode.prototype.start = function ( ...args ) {
			window.__lttpStarts++;
			window.__lttpActive++;
			window.__lttpMaxActive = Math.max( window.__lttpMaxActive, window.__lttpActive );
			this.__lttpLive = true;
			return start.apply( this, args );
		};
		AudioBufferSourceNode.prototype.stop = function ( ...args ) {
			silence( this );
			return stop.apply( this, args );
		};
	} );
}

// Remembers the highest value the progress element ever held: it resets to 0 when the post ends.
async function trackProgress( page ) {
	await page.addInitScript( () => {
		window.__lttpMaxProgress = 0;
		const descriptor = Object.getOwnPropertyDescriptor( HTMLProgressElement.prototype, 'value' );
		Object.defineProperty( HTMLProgressElement.prototype, 'value', {
			get() {
				return descriptor.get.call( this );
			},
			set( value ) {
				window.__lttpMaxProgress = Math.max( window.__lttpMaxProgress, value );
				descriptor.set.call( this, value );
			},
		} );
	} );
}

const starts = ( page ) => page.evaluate( () => window.__lttpStarts );
const active = ( page ) => page.evaluate( () => window.__lttpActive );
const maxActive = ( page ) => page.evaluate( () => window.__lttpMaxActive );

// The reader is not logged in: a fresh context carries no admin cookies.
async function readerPage( browser, baseURL ) {
	const context = await browser.newContext( {
		baseURL,
		storageState: { cookies: [], origins: [] },
	} );
	return { context, page: await context.newPage() };
}

async function createPost( requestUtils ) {
	const post = await requestUtils.createPost( {
		title: 'Listen test post',
		content: BODY,
		status: 'publish',
	} );
	return post.link;
}

test.describe( 'Listen to this post', () => {
	let link;

	test.beforeAll( async ( { requestUtils } ) => {
		link = await createPost( requestUtils );
	} );

	test( 'pressing Listen produces audio and progress', async ( { browser, baseURL } ) => {
		const { context, page } = await readerPage( browser, baseURL );
		const origin = new URL( baseURL ).origin;
		const foreign = [];
		const runtime = [];
		// The theme may load an avatar from Gravatar with the page: count only what Listen causes.
		let listening = false;
		await page.route( '**/*', ( route ) => {
			const url = route.request().url();
			if ( ! url.startsWith( 'data:' ) && ! url.startsWith( 'blob:' ) && new URL( url ).origin !== origin ) {
				if ( listening ) {
					foreign.push( url );
				}
				return route.abort();
			}
			if ( url.includes( '/build/sanotts/' ) || url.includes( '/voices/heartnano-dsp/' ) ) {
				runtime.push( url );
			}
			return route.continue();
		} );
		await countStarts( page );
		await trackProgress( page );
		await page.goto( link );

		const button = page.locator( '.lttp-toggle' );
		await expect( button ).toHaveText( 'Listen to this post' );
		await expect( page.locator( '.lttp-progress' ) ).toBeHidden();
		await page.waitForLoadState( 'networkidle' );
		listening = true;
		await button.click();
		await expect( button ).toHaveText( 'Pause' );
		await expect( page.locator( '.lttp-status' ) ).toHaveText( 'Loading voice…' );
		// The label carries the state; the progress bar has a name of its own.
		await expect( button ).not.toHaveAttribute( 'aria-pressed' );
		await expect( page.getByRole( 'progressbar', { name: 'Listening progress' } ) ).toBeVisible( { timeout: 60_000 } );

		await expect.poll( () => starts( page ), { timeout: 60_000 } ).toBe( 4 );
		await expect( button ).toHaveText( 'Listen to this post', { timeout: 60_000 } );
		await expect( page.locator( '.lttp-progress' ) ).toBeHidden();
		await expect( page.locator( '.lttp-progress' ) ).toHaveJSProperty( 'value', 0 );
		expect( await page.evaluate( () => window.__lttpMaxProgress ) ).toBe( 1 );

		// The runtime and the voice came from this site, and Listen sent nothing anywhere else.
		expect( runtime.some( ( url ) => url.endsWith( '/build/sanotts/heartnano_dsp.js' ) ) ).toBe( true );
		expect( runtime.some( ( url ) => url.endsWith( '/voices/heartnano-dsp/dsp_decoder_f32.data' ) ) ).toBe( true );
		expect( foreign ).toEqual( [] );
		await context.close();
	} );

	test( 'long, number-heavy and symbol-only sentences play to the end', async ( { browser, baseURL, requestUtils } ) => {
		// The post plays in real time.
		test.setTimeout( 180_000 );
		const long =
			'The quick brown fox jumps over the lazy dog while the patient reader waits for the next sentence to arrive, ' +
			'and the sound keeps going without a single pause or full stop because the writer wanted to see what would happen ' +
			'when a sentence ran past every limit that a small voice could handle';
		const numbers = 'It cost $1,234,567.89 on 12/22/2026 and then $9,876,543.21 on 11/30/2025, plus $5,555,555.55 on 01/01/2024.';
		const post = await requestUtils.createPost( {
			title: 'Hard sentences',
			content:
				`<!-- wp:paragraph --><p>${ long }.</p><!-- /wp:paragraph -->` +
				`<!-- wp:paragraph --><p>${ numbers }</p><!-- /wp:paragraph -->` +
				'<!-- wp:paragraph --><p>…</p><!-- /wp:paragraph -->' +
				'<!-- wp:paragraph --><p>The end.</p><!-- /wp:paragraph -->',
			status: 'publish',
		} );
		expect( long.length ).toBeGreaterThan( 280 );
		const { context, page } = await readerPage( browser, baseURL );
		const problems = [];
		page.on( 'pageerror', ( error ) => problems.push( error.message ) );
		await trackProgress( page );
		await page.goto( post.link );
		const button = page.locator( '.lttp-toggle' );
		await button.click();
		await expect( button ).toHaveText( 'Pause' );
		await expect( button ).toHaveText( 'Listen to this post', { timeout: 120_000 } );
		await expect( page.locator( '.lttp-status' ) ).toBeHidden();
		expect( await page.evaluate( () => window.__lttpMaxProgress ) ).toBe( 1 );
		expect( problems ).toEqual( [] );
		await context.close();
	} );

	test( 'pause then resume does not restart the post', async ( { browser, baseURL } ) => {
		const { context, page } = await readerPage( browser, baseURL );
		await countStarts( page );
		await page.goto( link );
		const button = page.locator( '.lttp-toggle' );
		await button.click();
		await expect.poll( () => starts( page ), { timeout: 60_000 } ).toBeGreaterThan( 0 );

		await button.click();
		await expect( button ).toHaveText( 'Resume' );
		const whilePaused = await starts( page );
		await button.click();
		await expect( button ).toHaveText( 'Pause' );

		await expect( button ).toHaveText( 'Listen to this post', { timeout: 60_000 } );
		const total = await starts( page );
		expect( total ).toBeGreaterThanOrEqual( whilePaused );
		expect( total ).toBe( 4 );
		await context.close();
	} );

	test( 'navigating away mid-sentence logs no console error', async ( { browser, baseURL } ) => {
		const { context, page } = await readerPage( browser, baseURL );
		const problems = [];
		page.on( 'console', ( message ) => {
			if ( [ 'error', 'warning' ].includes( message.type() ) ) {
				problems.push( message.text() );
			}
		} );
		page.on( 'pageerror', ( error ) => problems.push( error.message ) );
		await countStarts( page );
		await page.goto( link );
		await page.locator( '.lttp-toggle' ).click();
		await expect.poll( () => starts( page ), { timeout: 60_000 } ).toBeGreaterThan( 0 );

		await page.goto( '/' );
		await page.waitForTimeout( 1000 );
		expect( problems ).toEqual( [] );
		await context.close();
	} );

	test( 'a forged player in post content cannot choose where scripts load from', async ( { browser, baseURL, requestUtils } ) => {
		// WordPress lets an author save this markup. Its addresses must be ignored.
		const forged =
			'<div class="wp-block-listen-to-this-post-player" data-endpoint="https://evil.example/s.json" data-asset-base="https://evil.example/" data-voice="x" data-voice-base="https://evil.example/" data-nonce="x">' +
			'<button type="button" class="lttp-toggle">Forged</button><progress class="lttp-progress" hidden></progress><p class="lttp-status" hidden></p></div>';
		const post = await requestUtils.createPost( {
			title: 'Forged player post',
			content: BODY + '<!-- wp:html -->' + forged + '<!-- /wp:html -->',
			status: 'publish',
		} );
		const { context, page } = await readerPage( browser, baseURL );
		const foreign = [];
		await page.route( '**/*', ( route ) => {
			if ( route.request().url().includes( 'evil.example' ) ) {
				foreign.push( route.request().url() );
				return route.abort();
			}
			return route.continue();
		} );
		await countStarts( page );
		await page.goto( post.link );

		// The forged player names no post the server gave it, so it plays nothing.
		await page.locator( '.lttp-toggle', { hasText: 'Forged' } ).click();
		await expect( page.locator( '.lttp-status' ).last() ).toHaveText( 'Audio is not available in this browser.' );

		// The real player on the same page still plays, from this site.
		await page.locator( '.lttp-toggle' ).first().click();
		await expect.poll( () => starts( page ), { timeout: 60_000 } ).toBeGreaterThan( 0 );
		expect( foreign ).toEqual( [] );
		await context.close();
	} );

	test( 'a failing endpoint shows the retry message', async ( { browser, baseURL } ) => {
		const { context, page } = await readerPage( browser, baseURL );
		await page.route( '**/listen-to-this-post/v1/posts/**', ( route ) =>
			route.fulfill( { status: 500, body: '{}' } )
		);
		await page.goto( link );
		const button = page.locator( '.lttp-toggle' );
		await button.click();
		await expect( page.locator( '.lttp-status' ) ).toHaveText( 'Could not load this post. Try again.' );
		await expect( button ).toHaveText( 'Listen to this post' );
		await expect( button ).toBeEnabled();
		await expect( page.locator( '.lttp-progress' ) ).toBeHidden();
		await context.close();
	} );

	test( 'a failed voice data download ends in an error, and the next click plays', async ( { browser, baseURL } ) => {
		const { context, page } = await readerPage( browser, baseURL );
		let aborted = 0;
		await page.route( '**/snt_g2p.data', ( route ) => {
			if ( aborted === 0 ) {
				aborted++;
				return route.abort();
			}
			return route.continue();
		} );
		await countStarts( page );
		await page.goto( link );
		const button = page.locator( '.lttp-toggle' );
		await button.click();
		await expect( page.locator( '.lttp-status' ) ).toHaveText( 'Audio is not available in this browser.', { timeout: 30_000 } );
		await expect( button ).toHaveText( 'Listen to this post' );
		await expect( button ).toBeEnabled();
		expect( aborted ).toBe( 1 );

		await button.click();
		await expect.poll( () => starts( page ), { timeout: 60_000 } ).toBeGreaterThan( 0 );
		await expect( page.locator( '.lttp-status' ) ).toBeHidden();
		await context.close();
	} );

	test( 'pausing a stuck load lets the next click start a fresh one', async ( { browser, baseURL } ) => {
		const { context, page } = await readerPage( browser, baseURL );
		// The first request for the voice's meta.json never answers, so that load never ends.
		let voiceRequests = 0;
		await page.route( '**/voices/heartnano-dsp/meta.json', async ( route ) => {
			voiceRequests++;
			if ( voiceRequests === 1 ) {
				return new Promise( () => {} );
			}
			return route.continue();
		} );
		await countStarts( page );
		await page.goto( link );
		const button = page.locator( '.lttp-toggle' );
		await button.click();
		await expect( page.locator( '.lttp-status' ) ).toHaveText( 'Loading voice…' );
		await expect.poll( () => voiceRequests ).toBe( 1 );

		await button.click();
		await expect( button ).toHaveText( 'Listen to this post' );
		await expect( page.locator( '.lttp-status' ) ).toBeHidden();

		await button.click();
		await expect.poll( () => voiceRequests, { timeout: 30_000 } ).toBe( 2 );
		await expect.poll( () => starts( page ), { timeout: 60_000 } ).toBeGreaterThan( 0 );
		await context.close();
	} );

	test( 'a stale nonce is retried once without it', async ( { page, requestUtils } ) => {
		// The default context is logged in as the admin, so the markup carries a nonce.
		const requests = [];
		await page.route( '**/listen-to-this-post/v1/posts/**', ( route ) => {
			const nonce = route.request().headers()[ 'x-wp-nonce' ];
			requests.push( nonce ? 'nonce' : 'none' );
			if ( nonce ) {
				return route.fulfill( {
					status: 403,
					contentType: 'application/json',
					body: JSON.stringify( { code: 'rest_cookie_invalid_nonce', data: { status: 403 } } ),
				} );
			}
			return route.continue();
		} );
		await countStarts( page );
		await page.goto( link );
		await page.locator( '.lttp-toggle' ).click();
		await expect.poll( () => starts( page ), { timeout: 60_000 } ).toBeGreaterThan( 0 );
		expect( requests ).toEqual( [ 'nonce', 'none' ] );
		await expect( page.locator( '.lttp-status' ) ).toBeHidden();
	} );

	test( 'a runtime that cannot load shows the audio message and keeps the button', async ( { browser, baseURL } ) => {
		const { context, page } = await readerPage( browser, baseURL );
		await page.route( '**/sanotts/heartnano_dsp.js', ( route ) => route.abort() );
		await page.goto( link );
		const button = page.locator( '.lttp-toggle' );
		await button.click();
		await expect( page.locator( '.lttp-status' ) ).toHaveText( 'Audio is not available in this browser.' );
		await expect( button ).toHaveText( 'Listen to this post' );
		await expect( button ).toBeEnabled();
		await context.close();
	} );

	test( 'a logged-in author hears their draft in preview', async ( { page, requestUtils } ) => {
		// The default context is logged in as the admin.
		const draft = await requestUtils.createPost( {
			title: 'Draft to hear',
			content: BODY,
			status: 'draft',
		} );
		await countStarts( page );
		await page.goto( `/?p=${ draft.id }&preview=true` );
		const button = page.locator( '.lttp-toggle' );
		await button.click();
		await expect.poll( () => starts( page ), { timeout: 60_000 } ).toBe( 4 );
		await expect( button ).toHaveText( 'Listen to this post', { timeout: 60_000 } );
		await expect( page.locator( '.lttp-status' ) ).toBeHidden();
	} );

	test( 'without WebAssembly the button is disabled with a message', async ( { browser, baseURL } ) => {
		const { context, page } = await readerPage( browser, baseURL );
		await page.addInitScript( () => {
			delete window.WebAssembly;
		} );
		await page.goto( link );
		await page.locator( '.lttp-toggle' ).click();
		await expect( page.locator( '.lttp-status' ) ).toHaveText( 'Audio is not available in this browser.' );
		await expect( page.locator( '.lttp-toggle' ) ).toBeDisabled();
		await context.close();
	} );

	test( 'starting one player stops the other', async ( { browser, baseURL, requestUtils } ) => {
		const post = await requestUtils.createPost( {
			title: 'Two players',
			content: BODY + '<!-- wp:listen-to-this-post/player /-->',
			status: 'publish',
		} );
		const { context, page } = await readerPage( browser, baseURL );
		await page.goto( post.link );
		const first = page.locator( '.lttp-toggle' ).nth( 0 );
		const second = page.locator( '.lttp-toggle' ).nth( 1 );
		await expect( page.locator( '.lttp-toggle' ) ).toHaveCount( 2 );

		await first.click();
		await expect( page.locator( '.lttp-progress' ).nth( 0 ) ).toBeVisible( { timeout: 60_000 } );
		await second.click();
		await expect( first ).toHaveText( 'Listen to this post' );
		await expect( second ).toHaveText( 'Pause' );
		await expect( page.locator( '.lttp-progress' ).nth( 0 ) ).toBeHidden();
		await context.close();
	} );

	// Two players on one post. Everything fetched after `hold()` waits for `release()`, so the
	// second player is still loading when we look. Starts are counted for the whole page: while the
	// second player is held it cannot start a source, so any start or sounding source is the first's.
	async function twoPlayers( browser, baseURL, requestUtils ) {
		const post = await requestUtils.createPost( {
			title: 'Two players held',
			content: BODY + '<!-- wp:listen-to-this-post/player /-->',
			status: 'publish',
		} );
		const { context, page } = await readerPage( browser, baseURL );
		let gate = null;
		let release = () => {};
		// Holds for the next endpoint requests, taken in order: each holdNext() delays one request.
		const holds = [];
		await page.route( '**/listen-to-this-post/v1/posts/**', async ( route ) => {
			const mine = holds.shift();
			if ( mine ) {
				await mine;
			}
			if ( gate ) {
				await gate;
			}
			await route.continue();
		} );
		await countStarts( page );
		await page.goto( post.link );
		const buttons = page.locator( '.lttp-toggle' );
		await expect( buttons ).toHaveCount( 2 );
		return {
			context,
			page,
			first: buttons.nth( 0 ),
			second: buttons.nth( 1 ),
			firstProgress: page.locator( '.lttp-progress' ).nth( 0 ),
			hold() {
				gate = new Promise( ( resolve ) => {
					release = resolve;
				} );
			},
			release: () => release(),
			holdNext() {
				let open;
				holds.push( new Promise( ( resolve ) => {
					open = resolve;
				} ) );
				return open;
			},
		};
	}

	test( 'a playing player is silent as soon as another is clicked', async ( { browser, baseURL, requestUtils } ) => {
		const t = await twoPlayers( browser, baseURL, requestUtils );
		await t.first.click();
		await expect( t.firstProgress ).toBeVisible( { timeout: 60_000 } );
		await expect.poll( () => starts( t.page ) ).toBeGreaterThan( 0 );

		t.hold();
		await t.second.click();
		// The second player is still waiting for its sentences.
		await expect( t.second ).toHaveText( 'Pause' );
		await expect( t.second.locator( 'xpath=..' ).locator( '.lttp-status' ) ).toHaveText( 'Loading voice…' );
		await expect( t.first ).toHaveText( 'Listen to this post' );
		await expect( t.firstProgress ).toBeHidden();
		await expect( t.firstProgress ).toHaveJSProperty( 'value', 0 );
		const startsAtClick = await starts( t.page );
		expect( await active( t.page ) ).toBe( 0 );

		await t.page.waitForTimeout( 2500 );
		expect( await starts( t.page ) ).toBe( startsAtClick );
		expect( await active( t.page ) ).toBe( 0 );

		t.release();
		await expect.poll( () => starts( t.page ), { timeout: 60_000 } ).toBeGreaterThan( startsAtClick );
		await t.context.close();
	} );

	test( 'a paused player does not sound again when another is clicked', async ( { browser, baseURL, requestUtils } ) => {
		const t = await twoPlayers( browser, baseURL, requestUtils );
		await t.first.click();
		await expect.poll( () => starts( t.page ), { timeout: 60_000 } ).toBeGreaterThan( 0 );
		// Pause while a chunk is sounding, not in the gap between two sentences.
		await expect.poll( () => active( t.page ) ).toBe( 1 );
		await t.first.click();
		await expect( t.first ).toHaveText( 'Resume' );

		t.hold();
		await t.second.click();
		await expect( t.second.locator( 'xpath=..' ).locator( '.lttp-status' ) ).toHaveText( 'Loading voice…' );
		await expect( t.first ).toHaveText( 'Listen to this post' );
		await expect( t.firstProgress ).toBeHidden();
		const startsAtClick = await starts( t.page );
		// The paused chunk is gone, not merely waiting for the shared context to resume.
		expect( await active( t.page ) ).toBe( 0 );

		await t.page.waitForTimeout( 2500 );
		expect( await starts( t.page ) ).toBe( startsAtClick );
		expect( await active( t.page ) ).toBe( 0 );

		t.release();
		await expect.poll( () => starts( t.page ), { timeout: 60_000 } ).toBeGreaterThan( startsAtClick );
		await t.context.close();
	} );

	test( 'a player still loading is dropped when another is clicked', async ( { browser, baseURL, requestUtils } ) => {
		const t = await twoPlayers( browser, baseURL, requestUtils );
		const releaseFirst = t.holdNext();
		await t.first.click();
		await expect( t.first ).toHaveText( 'Pause' );
		await t.second.click();
		await expect( t.first ).toHaveText( 'Listen to this post' );
		await expect( t.second ).toHaveText( 'Pause' );
		await expect.poll( () => starts( t.page ), { timeout: 60_000 } ).toBeGreaterThan( 0 );

		releaseFirst();
		await t.page.waitForTimeout( 2500 );
		await expect( t.first ).toHaveText( 'Listen to this post' );
		await expect( t.first.locator( 'xpath=..' ).locator( '.lttp-status' ) ).toBeHidden();
		await expect( t.firstProgress ).toBeHidden();
		expect( await maxActive( t.page ) ).toBe( 1 );
		await t.context.close();
	} );

	test( 'the last click wins when two players are loading', async ( { browser, baseURL, requestUtils } ) => {
		const t = await twoPlayers( browser, baseURL, requestUtils );
		const releaseFirst = t.holdNext();
		const releaseSecond = t.holdNext();
		await t.first.click();
		await t.second.click();
		await expect( t.first ).toHaveText( 'Listen to this post' );
		await t.first.click();
		await expect( t.first ).toHaveText( 'Pause' );
		await expect( t.second ).toHaveText( 'Listen to this post' );
		await expect.poll( () => starts( t.page ), { timeout: 60_000 } ).toBeGreaterThan( 0 );

		releaseFirst();
		releaseSecond();
		await t.page.waitForTimeout( 2500 );
		await expect( t.second ).toHaveText( 'Listen to this post' );
		await expect( t.second.locator( 'xpath=..' ).locator( '.lttp-status' ) ).toBeHidden();
		expect( await maxActive( t.page ) ).toBe( 1 );
		await expect( t.first ).toHaveText( /Pause|Listen to this post/ );
		await t.context.close();
	} );

	test.describe( 'placed by hand', () => {
		function wpCli( ...args ) {
			return execFileSync( 'npx', [ 'wp-env', 'run', 'cli', 'wp', ...args ], { encoding: 'utf8' } );
		}

		// Auto-insert off, so the only player on the page is the one placed by hand.
		test.beforeAll( () => {
			wpCli( 'option', 'update', 'lttp_auto_insert', '0' );
		} );

		test.afterAll( () => {
			wpCli( 'option', 'delete', 'lttp_auto_insert' );
		} );

		test( 'the block is in the inserter and plays on the front end', async ( { admin, editor, page, browser, baseURL } ) => {
			await admin.createNewPost( { title: 'Placed by hand' } );
			await editor.insertBlock( { name: 'core/paragraph', attributes: { content: 'Words to hear.' } } );

			await page.getByRole( 'button', { name: 'Block Inserter', exact: true } ).click();
			await page.getByRole( 'searchbox', { name: 'Search' } ).fill( 'Listen to this post' );
			await page.getByRole( 'option', { name: 'Listen to this post' } ).click();
			await expect( editor.canvas.locator( '.wp-block-listen-to-this-post-player' ) ).toBeVisible();

			const id = await editor.publishPost();
			const reader = await readerPage( browser, baseURL );
			await countStarts( reader.page );
			await reader.page.goto( `/?p=${ id }` );
			const button = reader.page.locator( '.lttp-toggle' );
			await expect( button ).toHaveCount( 1 );
			await button.click();
			await expect.poll( () => starts( reader.page ), { timeout: 60_000 } ).toBe( 2 );
			await expect( button ).toHaveText( 'Listen to this post', { timeout: 60_000 } );
			await reader.context.close();
		} );
	} );

	test.describe( 'site language without a voice', () => {
		let before; // The WPLANG value before the test, or null when the option did not exist.

		function wp( ...args ) {
			return execFileSync( 'npx', [ 'wp-env', 'run', 'cli', 'wp', ...args ], { encoding: 'utf8' } );
		}

		// update_option() refuses a language whose pack is not installed and stores nothing. Write the
		// row directly so the test needs no download.
		function setWplang( value ) {
			const php =
				value === null
					? "global $wpdb; $wpdb->delete( $wpdb->options, array( 'option_name' => 'WPLANG' ) ); wp_cache_flush();"
					: "global $wpdb; $wpdb->delete( $wpdb->options, array( 'option_name' => 'WPLANG' ) ); $wpdb->insert( $wpdb->options, array( 'option_name' => 'WPLANG', 'option_value' => " +
					  JSON.stringify( value ) +
					  ", 'autoload' => 'yes' ) ); wp_cache_flush();";
			wp( 'eval', php );
		}

		test.beforeAll( () => {
			const out = wp( 'eval', "echo 'WPLANG=[' . get_option( 'WPLANG', 'unset:' ) . ']';" );
			const value = out.match( /WPLANG=\[(.*)\]/ )[ 1 ];
			before = value === 'unset:' ? null : value;
			setWplang( 'pt_BR' );
		} );

		test.afterAll( () => {
			setWplang( before );
		} );

		test( 'a post shows no player button', async ( { browser, baseURL } ) => {
			const { context, page } = await readerPage( browser, baseURL );
			await page.goto( link );
			await expect( page.locator( 'h1, h2' ).first() ).toBeVisible();
			await expect( page.locator( '.lttp-toggle' ) ).toHaveCount( 0 );
			await expect( page.locator( '.wp-block-listen-to-this-post-player' ) ).toHaveCount( 0 );
			await context.close();
		} );
	} );
} );
