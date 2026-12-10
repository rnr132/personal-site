#!/usr/bin/env node
/*
 * Checks every level in js/levels.js and js/custom-levels.js:
 *   - the data parses (layers, blaster specs, locks)
 *   - every colour letter exists in js/palette.js
 *   - each colour's blasters carry exactly the shots its cubes need
 *   - the solver can clear the sculpture with the given queue and slots
 *
 *   node tools/validate-levels.js          check everything
 *   node tools/validate-levels.js --path   also print a winning lane order
 * Exits with code 1 if any level fails.
 */
'use strict';
const path = require('path');
const E = require('../js/engine.js');
const { PALETTE } = require('../js/palette.js');

const showPath = process.argv.includes('--path');
const sets = [
  ['built-in', require(path.join(__dirname, '..', 'js', 'levels.js'))],
  ['custom', require(path.join(__dirname, '..', 'js', 'custom-levels.js'))],
];

let failed = 0, checked = 0;
const ids = new Set();

for (const [label, list] of sets) {
  list.forEach((def, n) => {
    checked++;
    const tag = label + ' #' + (n + 1) + ' ' + (def && def.name ? '"' + def.name + '"' : '');
    const problems = [];
    let level;
    try {
      level = E.parseLevel(def);
    } catch (err) {
      problems.push(err.message);
    }
    if (!def.id) problems.push('missing "id" (used to remember progress)');
    else if (ids.has(def.id)) problems.push('duplicate id "' + def.id + '"');
    else ids.add(def.id);

    let result = null;
    if (level) {
      const used = new Set(level.cubes.map((c) => c.c));
      for (const lane of level.lanes) for (const b of lane) used.add(b.c);
      for (const l of level.locks) used.add(l.c);
      for (const c of used) if (!PALETTE[c]) problems.push('unknown colour letter "' + c + '"');
      for (const l of level.locks) if (!level.cubes.some((c) => c.c === l.c)) problems.push('lock colour "' + l.c + '" has no cubes, so the slot never opens');
      if (level.locks.length >= level.slots) problems.push('every slot is locked');
      if (!level.lanes.length) problems.push('no blaster lanes');
      problems.push(...E.ammoBalance(level));
      if (!problems.length) {
        result = E.solve(level, { maxStates: 2000000 });
        if (!result.solvable) problems.push(result.aborted ? 'solver gave up (too many states); simplify the queue' : 'no order of deploys clears the sculpture');
      }
    }
    if (problems.length) {
      failed++;
      console.log('✗ ' + tag);
      for (const p of problems) console.log('    - ' + p);
    } else {
      const blasters = level.lanes.reduce((a, l) => a + l.length, 0);
      console.log('✓ ' + tag.padEnd(34) + level.cubes.length + ' cubes, ' + blasters + ' blasters, solved in ' + result.states + ' states');
      if (showPath) console.log('    lanes: ' + result.path.map((l) => l + 1).join(' '));
    }
  });
}

console.log('\n' + (checked - failed) + ' of ' + checked + ' levels OK');
process.exit(failed ? 1 : 0);
