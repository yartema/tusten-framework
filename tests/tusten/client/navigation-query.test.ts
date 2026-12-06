import { describe, expect, it } from 'vitest'
import { patchQuery } from '../../../packages/tusten/src/client/navigation/query'

describe('patchQuery', () => {
    it('добавляет параметры', () => {
        expect(patchQuery('', { tab: 'users' })).toBe('tab=users')
        expect(patchQuery('?a=1', { tab: 'users' })).toBe('a=1&tab=users')
    })

    it('обновляет существующий параметр, сохраняя остальные', () => {
        expect(patchQuery('?page=1&tab=all', { tab: 'users' })).toBe('page=1&tab=users')
    })

    it('удаляет параметр по undefined и null', () => {
        expect(patchQuery('?page=1&tab=all', { tab: undefined })).toBe('page=1')
        expect(patchQuery('?page=1&tab=all', { tab: null })).toBe('page=1')
    })

    it('сохраняет пустую строку как значение', () => {
        expect(patchQuery('', { filter: '' })).toBe('filter=')
    })

    it('кодирует значения', () => {
        expect(patchQuery('', { q: 'hello world' })).toBe('q=hello+world')
    })

    it('приводит числа и boolean к строке', () => {
        expect(patchQuery('', { page: 2, active: true })).toBe('page=2&active=true')
    })
})
