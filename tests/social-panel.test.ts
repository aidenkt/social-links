import { describe, expect, it } from 'vitest'
import { getSocialListInnerLayoutClass, SOCIAL_LIST_SLOT_CLASS } from '../src/lib/social-panel'

const classes = (s: string) => s.split(' ')

describe('social panel', () => {
  it('puts 1 or 2 links at the top and centres 3, in a slot that keeps its height', () => {
    for (const n of [0, 1, 2]) expect(classes(getSocialListInnerLayoutClass(n))).toEqual(expect.arrayContaining(['absolute', 'justify-start']))
    expect(classes(getSocialListInnerLayoutClass(3))).toEqual(expect.arrayContaining(['absolute', 'justify-center']))
  })

  it('grows for more than 3 links instead of letting them run out of the panel', () => {
    expect(classes(SOCIAL_LIST_SLOT_CLASS)).toContain('min-h-[15rem]')
    expect(classes(SOCIAL_LIST_SLOT_CLASS)).not.toContain('h-[15rem]')
    for (const n of [4, 20]) {
      expect(classes(getSocialListInnerLayoutClass(n))).toContain('relative')
      expect(classes(getSocialListInnerLayoutClass(n))).not.toContain('absolute')
    }
  })
})
