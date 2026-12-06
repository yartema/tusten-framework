import { describe, expect, it } from 'vitest'
import * as core from '../../../packages/tusten/src/index'
import { RECORD_BRAND, markBrand } from '../../../packages/tusten/src/entity/brand'
import { isWireRecord, isWireRecordSet } from '../../../packages/tusten/src/entity'
import { TustenError } from '../../../packages/tusten/src/core/errors'

describe('entity: бренды и guards', () => {
    it('isRecord работает для live и не работает для wire', () => {
        const rec = new core.Record({ rawData: { id: 1 } })
        expect(core.isRecord(rec)).toBe(true)
        expect(core.isRecord(rec.toJSON())).toBe(false)
        expect(core.isRecord(null)).toBe(false)
        expect(core.isRecord({})).toBe(false)
    })

    it('isRecord не зависит от instanceof (другой чанк)', () => {
        const alien = Object.create(null) as object
        markBrand(alien, RECORD_BRAND)

        expect(alien instanceof core.Record).toBe(false)
        expect(core.isRecord(alien)).toBe(true)
    })

    it('прочие guards не срабатывают на Record', () => {
        const rec = new core.Record({ rawData: { id: 1 } })
        expect(core.isRecordSet(rec)).toBe(false)
        expect(core.isDataSet(rec)).toBe(false)
        expect(core.isQuery(rec)).toBe(false)
        expect(core.isService(rec)).toBe(false)
        expect(core.isMemory(rec)).toBe(false)
        expect(core.isSlice(rec)).toBe(false)
    })

    it('бренд не enumerable и не попадает в JSON', () => {
        const rec = new core.Record({ rawData: { id: 1 } })
        const symbols = Object.getOwnPropertySymbols(core.Record.prototype)
        expect(symbols).toContain(Symbol.for('tusten/Record'))
        expect(Object.keys(rec)).not.toContain('tusten/Record')
        expect(JSON.stringify(rec)).not.toContain('tusten/Record')
    })

    it('isWireRecord/isWireRecordSet проверяют форму', () => {
        expect(isWireRecord({ _type: 'record', d: [], s: [] })).toBe(true)
        expect(isWireRecord({ _type: 'recordset', d: [], s: [] })).toBe(false)
        expect(isWireRecord({ _type: 'record', d: {}, s: [] })).toBe(false)

        expect(isWireRecordSet({ _type: 'recordset', d: [], s: [] })).toBe(true)
        expect(isWireRecordSet({ _type: 'recordset', d: [], s: [], meta: { total: 0 } })).toBe(true)
        expect(isWireRecordSet({ _type: 'record', d: [], s: [] })).toBe(false)
        expect(isWireRecordSet(null)).toBe(false)
    })
})

describe('entity: публичный API @tusten/core', () => {
    it('экспортирует Record и Field, но не алиас EntityRecord', () => {
        expect('Record' in core).toBe(true)
        expect('EntityRecord' in core).toBe(false)
        expect('Field' in core).toBe(true)
        expect('createField' in core).toBe(true)
        expect('defineRecord' in core).toBe(true)
    })

    it('Record доступен через публичный entry point', () => {
        const rec = new core.Record({ rawData: { id: 1, name: 'John' } })
        expect(rec.get('name')).toBe('John')
        expect(core.isRecord(rec)).toBe(true)
        expect(rec.toJSON()._type).toBe('record')
    })

    it('defineRecord через публичный API', () => {
        class PublicUser extends core.Record<{ id: number }> {
            static readonly entityName = 'PublicUser'
        }
        expect(core.defineRecord(PublicUser)).toBe(PublicUser)

        const rec = core.Record.fromWire({
            _type: 'record',
            _entity: 'PublicUser',
            d: [1],
            s: [{ n: 'id', t: 'Число целое' }],
        })
        expect(rec).toBeInstanceOf(PublicUser)
    })

    it('defineRecord без entityName бросает TustenError', () => {
        class NoName extends core.Record<{ id: number }> {}
        expect(() => core.defineRecord(NoName)).toThrow(TustenError)
    })
})
