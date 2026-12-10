/*
 * Your own levels. They appear after the built-in ones under "Your levels".
 * Run `node tools/validate-levels.js` after editing to check they can be won.
 *
 * Format (see the README for more):
 *   id      unique text, used to remember that you cleared it
 *   name    shown in the game
 *   slots   how many blasters can be active at once (default 5)
 *   locks   optional: [{ "slot": 4, "colour": "b" }] keeps slot 5 shut until
 *           every blue cube is gone (slots count from 0)
 *   lanes   columns of blasters; each is a colour letter plus a shot count,
 *           e.g. "r12". Put "?" in front ("?r12") to hide it until it is next.
 *   layers  the sculpture from the bottom layer up. Each layer is a list of
 *           rows (back to front), each row a string of colour letters (left to
 *           right). "." is empty. An UPPERCASE letter is an ice cube (2 hits).
 *
 * Colour letters: r red, o orange, y yellow, g green, t teal, b blue,
 * p purple, k pink, w cream, d charcoal, n brown.
 *
 * Each colour's blasters must carry exactly as many shots as its cubes need
 * (one per cube, two per ice cube).
 */
(function (root) {
  const CUSTOM_LEVELS = [
    {
      id: 'my-first-tower',
      name: 'Little tower',
      slots: 4,
      lanes: [
        ['b4', 'r9'],
        ['y6', 'b4'],
      ],
      layers: [
        ['rrr', 'rrr', 'rrr'],
        ['bbb', 'b.b', 'bbb'],
        ['.y.', 'yYy', '.y.'],
      ],
    },
  ];
  if (typeof module === 'object' && module.exports) module.exports = CUSTOM_LEVELS;
  else root.CHIP_CUSTOM_LEVELS = CUSTOM_LEVELS;
})(typeof self !== 'undefined' ? self : this);
