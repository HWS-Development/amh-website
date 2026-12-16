import assert from 'node:assert/strict';
import test from 'node:test';
import { findBookingBadgeTop } from '../src/lib/bookingBadge.js';

const viewport = { top: 10, bottom: 730 };
const resting = { top: 646, left: 12, right: 90, height: 78 };

test('Book Direct stays at its anchor if the controls are next to it or already clear', () => {
  assert.equal(findBookingBadgeTop(resting, viewport, [
    { left: 120, right: 319, top: 650, bottom: 723, clearance: 16 },
    { left: 20, right: 300, top: 390, bottom: 620, clearance: 16 },
  ]), resting.top);
});

test('Book Direct moves above multiple overlapping controls without leaving the viewport', () => {
  assert.equal(findBookingBadgeTop(resting, viewport, [
    { left: 15, right: 300, top: 654, bottom: 718, clearance: 22 },
    { left: 20, right: 300, top: 504, bottom: 624, clearance: 22 },
  ]), 404);
});

test('a shorter visual viewport clamps the existing badge into reach', () => {
  assert.equal(findBookingBadgeTop(resting, { top: 42, bottom: 408 }, []), 330);
});
