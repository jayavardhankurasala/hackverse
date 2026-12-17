import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canStaffTransition, retryDelaySeconds } from '../lib/workflow/rules.ts'

test('only assigned staff or admins can progress tickets', () => {
  assert.equal(canStaffTransition('STUDENT', 'a', 'a', 'ASSIGNED', 'IN_PROGRESS'), false)
  assert.equal(canStaffTransition('STAFF', 'a', 'b', 'ASSIGNED', 'IN_PROGRESS'), false)
  assert.equal(canStaffTransition('STAFF', 'a', 'a', 'ASSIGNED', 'IN_PROGRESS'), true)
  assert.equal(canStaffTransition('ADMIN', 'a', 'b', 'IN_PROGRESS', 'RESOLVED'), true)
})
test('closed and unassigned tickets cannot be resolved by staff', () => {
  assert.equal(canStaffTransition('STAFF', 'a', 'a', 'CLOSED', 'RESOLVED'), false)
  assert.equal(canStaffTransition('STAFF', 'a', 'a', 'SUBMITTED', 'RESOLVED'), false)
})
test('retry backoff is bounded', () => {
  assert.equal(retryDelaySeconds(1), 60)
  assert.equal(retryDelaySeconds(100), 3600)
})
