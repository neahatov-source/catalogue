import test from 'node:test'
import assert from 'node:assert/strict'
import { contactHref } from '../src/contacts.ts'

const item = (type: any, value: string) => ({ id: '1', type, label: '', value })

test('javascript: and data: links are blocked', () => {
  assert.equal(contactHref(item('site', 'javascript:alert(1)')), '')
  assert.equal(contactHref(item('telegram', 'data:text/html,x')), '')
})

test('normal links still work', () => {
  assert.equal(contactHref(item('site', 'https://example.com')), 'https://example.com')
  assert.equal(contactHref(item('email', 'mailto:a@b.c')), 'mailto:a@b.c')
  assert.equal(contactHref(item('telegram', '@name')), 'https://t.me/name')
  assert.equal(contactHref(item('phone', '+7 900 000-00-00')), 'tel:+79000000000')
})
