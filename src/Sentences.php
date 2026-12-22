<?php
/**
 * Turns post HTML into an ordered list of sentences.
 *
 * @package ListenToThisPost
 */

namespace ListenToThisPost;

defined( 'ABSPATH' ) || exit;

/**
 * Sentence extraction.
 */
class Sentences {

	/**
	 * Longest sentence sent to the browser, in characters. The bundled voice takes about 207
	 * phoneme tokens per call and a number can expand to five tokens per character, so the
	 * player also splits a sentence the voice refuses.
	 */
	const MAX_LENGTH = 150;

	const CODE_SAMPLE = 'Code sample.';

	/**
	 * Elements removed with their content.
	 */
	const DROPPED = array( 'figure', 'img', 'iframe', 'script', 'style', 'table', 'svg', 'form', 'nav', 'select', 'textarea', 'noscript', 'template' );

	/**
	 * Elements whose text is read as one unit, in document order.
	 */
	const BLOCKS = array( 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'blockquote', 'figcaption', 'dt', 'dd', 'div', 'pre', 'ul', 'ol', 'section', 'article', 'aside', 'details', 'summary', 'main', 'header', 'footer' );

	/**
	 * Abbreviations after which a full stop does not end a sentence.
	 */
	const ABBREVIATIONS = array( 'e.g.', 'i.e.', 'etc.', 'vs.', 'Mr.', 'Mrs.', 'Dr.', 'Sr.', 'Sra.' );

	/**
	 * Sentences of a post as a reader sees it: the filtered title, then the filtered content.
	 *
	 * @param \WP_Post $post Post.
	 * @return string[] Sentences, or an empty array when nothing is readable.
	 */
	public static function for_post( \WP_Post $post ): array {
		$had_post = array_key_exists( 'post', $GLOBALS );
		$previous = $had_post ? $GLOBALS['post'] : null;
		$title    = apply_filters( 'the_title', $post->post_title, $post->ID ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core filter: the reader hears the title as the page shows it.

		// phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- the_content filters read the global post.
		$GLOBALS['post'] = $post;
		try {
			setup_postdata( $post );
			$html = apply_filters( 'the_content', $post->post_content ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core filter: the reader hears the content as the page shows it.
		} finally {
			// wp_reset_postdata() only restores the main query's post, which a REST request does not have.
			if ( $previous instanceof \WP_Post ) {
				// phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
				$GLOBALS['post'] = $previous;
				setup_postdata( $previous );
			} else {
				wp_reset_postdata();
				if ( $had_post ) {
					// phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited
					$GLOBALS['post'] = $previous;
				} else {
					unset( $GLOBALS['post'] );
				}
			}
		}

		return self::from_html( $title, $html );
	}

	/**
	 * Split a post into sentences, title first.
	 *
	 * @param string $title Post title.
	 * @param string $html  Rendered post content.
	 * @return string[] Sentences, or an empty array when nothing is readable.
	 */
	public static function from_html( string $title, string $html ): array {
		$units = self::block_texts( $html );

		$sentences = array();
		foreach ( $units as $unit ) {
			if ( self::CODE_SAMPLE === $unit ) {
				$sentences[] = $unit;
				continue;
			}
			foreach ( self::split( $unit ) as $sentence ) {
				$sentences[] = $sentence;
			}
		}

		$readable = array_diff( $sentences, array( self::CODE_SAMPLE ) );
		if ( empty( $readable ) ) {
			return array();
		}

		$title = trim( preg_replace( '/\s+/u', ' ', wp_strip_all_tags( html_entity_decode( $title, ENT_QUOTES, 'UTF-8' ) ) ) );
		if ( '' !== $title ) {
			if ( ! preg_match( '/[.!?]$/u', $title ) ) {
				$title .= '.';
			}
			array_splice( $sentences, 0, 0, self::cap( $title ) );
		}

		return $sentences;
	}

	/**
	 * Read the text of each block-level element in document order.
	 *
	 * A code block gives the marker text; a run of them gives one marker.
	 *
	 * @param string $html Post HTML.
	 * @return string[]
	 */
	private static function block_texts( string $html ): array {
		if ( '' === trim( $html ) ) {
			return array();
		}

		$previous = libxml_use_internal_errors( true );
		$doc      = new \DOMDocument();
		$doc->loadHTML( '<?xml encoding="UTF-8"><body>' . $html . '</body>', LIBXML_NOERROR | LIBXML_NOWARNING );
		libxml_clear_errors();
		libxml_use_internal_errors( $previous );

		$xpath = new \DOMXPath( $doc );

		$drop = array();
		foreach ( self::DROPPED as $tag ) {
			$drop[] = '//' . $tag;
		}
		$drop[] = '//*[contains(concat(" ", normalize-space(@class), " "), "wp-block-listen-to-this-post-player")]';
		// Footnote markers: the core Footnotes format, and the "fn" class older plugins use.
		$drop[] = '//sup[@data-fn]';
		$drop[] = '//sup[contains(concat(" ", normalize-space(@class), " "), " fn ")]';
		foreach ( iterator_to_array( $xpath->query( implode( '|', $drop ) ) ) as $node ) {
			if ( $node->parentNode ) {
				$node->parentNode->removeChild( $node );
			}
		}

		// A line break separates words: without a space, "one.<br>Two" reads as one word.
		foreach ( iterator_to_array( $doc->getElementsByTagName( 'br' ) ) as $node ) {
			$node->parentNode->replaceChild( $doc->createTextNode( ' ' ), $node );
		}

		$units = array();
		self::walk( $doc->getElementsByTagName( 'body' )->item( 0 ), $units );
		return $units;
	}

	/**
	 * Collect block text depth-first, so a block holding other blocks is not read twice.
	 *
	 * @param \DOMNode $node  Node to walk.
	 * @param string[] $units Collected units, by reference.
	 */
	private static function walk( \DOMNode $node, array &$units ): void {
		$loose = '';
		foreach ( iterator_to_array( $node->childNodes ) as $child ) {
			if ( XML_ELEMENT_NODE === $child->nodeType && in_array( $child->nodeName, self::BLOCKS, true ) ) {
				self::flush( $loose, $units );
				if ( 'pre' === $child->nodeName ) {
					if ( end( $units ) !== self::CODE_SAMPLE ) {
						$units[] = self::CODE_SAMPLE;
					}
				} elseif ( self::has_block_child( $child ) ) {
					self::walk( $child, $units );
				} else {
					self::flush( $child->textContent, $units );
				}
			} else {
				$loose .= $child->textContent;
			}
		}
		self::flush( $loose, $units );
	}

	/**
	 * Whether an element contains block-level elements.
	 *
	 * @param \DOMElement $element Element to check.
	 */
	private static function has_block_child( \DOMElement $element ): bool {
		foreach ( $element->getElementsByTagName( '*' ) as $descendant ) {
			if ( in_array( $descendant->nodeName, self::BLOCKS, true ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Add normalised text to the units when it has any.
	 *
	 * @param string   $text  Raw text; cleared on return.
	 * @param string[] $units Collected units, by reference.
	 */
	private static function flush( string &$text, array &$units ): void {
		$clean = self::shorten_urls( trim( preg_replace( '/\s+/u', ' ', $text ) ) );
		$text  = '';
		if ( '' !== $clean ) {
			$units[] = $clean;
		}
	}

	/**
	 * Replace each written-out web address with its host name, so "https://example.com/a/b?c=1"
	 * is read as "example.com". Punctuation that ends the address stays in the sentence.
	 *
	 * @param string $text Normalised text.
	 */
	private static function shorten_urls( string $text ): string {
		return (string) preg_replace_callback(
			'~\bhttps?://\S+~iu',
			static function ( array $match ): string {
				$end  = preg_match( '/[.,;:!?)\]"\'\x{201D}\x{2019}]+$/u', $match[0], $tail ) ? $tail[0] : '';
				$url  = substr( $match[0], 0, strlen( $match[0] ) - strlen( $end ) );
				$host = preg_match( '~^https?://(?:www\.)?([^/?#]+)~i', $url, $found ) ? $found[1] : $url;
				return $host . $end;
			},
			$text
		);
	}

	/**
	 * Split one text into sentences and cap each at the maximum length.
	 *
	 * @param string $text Normalised text.
	 * @return string[]
	 */
	private static function split( string $text ): array {
		$parts = preg_split( '/(?<=[.!?])\s+(?=[\p{Lu}\d])/u', $text );
		$out   = array();
		$carry = '';
		foreach ( $parts as $part ) {
			$piece = '' === $carry ? $part : $carry . ' ' . $part;
			if ( self::ends_with_abbreviation( $piece ) ) {
				$carry = $piece;
				continue;
			}
			$carry = '';
			foreach ( self::cap( $piece ) as $capped ) {
				$out[] = $capped;
			}
		}
		if ( '' !== $carry ) {
			foreach ( self::cap( $carry ) as $capped ) {
				$out[] = $capped;
			}
		}
		return $out;
	}

	/**
	 * Whether text ends in a listed abbreviation, so the split after it was false.
	 *
	 * @param string $text Text to check.
	 */
	private static function ends_with_abbreviation( string $text ): bool {
		foreach ( self::ABBREVIATIONS as $abbreviation ) {
			$length = strlen( $abbreviation );
			if ( strlen( $text ) >= $length && 0 === strcasecmp( substr( $text, -$length ), $abbreviation ) ) {
				$before = strlen( $text ) > $length ? substr( $text, -$length - 1, 1 ) : ' ';
				if ( ' ' === $before || strlen( $text ) === $length || '(' === $before ) {
					return true;
				}
			}
		}
		return false;
	}

	/**
	 * Split text over the maximum length at the last ", " or space before it.
	 *
	 * @param string $text Sentence.
	 * @return string[]
	 */
	private static function cap( string $text ): array {
		$out = array();
		while ( mb_strlen( $text ) > self::MAX_LENGTH ) {
			$window = mb_substr( $text, 0, self::MAX_LENGTH );
			// A comma followed by a space, so "5,555,555.55" is not cut inside the number. The
			// window reaches one character further, for the space after a comma at its end.
			$comma = mb_strrpos( mb_substr( $text, 0, self::MAX_LENGTH + 1 ), ', ' );
			$space = mb_strrpos( $window, ' ' );
			if ( false !== $comma && $comma > 0 ) {
				$cut = $comma + 1;
			} elseif ( false !== $space && $space > 0 ) {
				$cut = $space;
			} else {
				$cut = self::MAX_LENGTH;
			}
			$out[] = trim( mb_substr( $text, 0, $cut ) );
			$text  = trim( mb_substr( $text, $cut ) );
		}
		if ( '' !== $text ) {
			$out[] = $text;
		}
		return $out;
	}
}
