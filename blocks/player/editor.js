/**
 * Registers the player block in the editor, so it can be placed by hand.
 *
 * The block has no settings. The editor shows a static button in its place; the server renders
 * the real player, so nothing is saved in the post content.
 */
import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps } from '@wordpress/block-editor';
import { createElement } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

function Edit() {
	return createElement(
		'div',
		useBlockProps(),
		createElement(
			'button',
			{ type: 'button', className: 'lttp-toggle wp-element-button', disabled: true },
			__( 'Listen to this post', 'viva-voz-listen-to-this-post' )
		)
	);
}

registerBlockType( 'listen-to-this-post/player', {
	edit: Edit,
	save: () => null,
} );
