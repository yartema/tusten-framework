import { describe, expect, it } from 'vitest'
import {
    ArrayField,
    BooleanField,
    DateField,
    Field,
    FieldType,
    IntegerField,
    ObjectField,
    RealField,
    StringField,
    UuidField,
    createField,
    createFieldForValue,
    inferFieldType,
    registerFieldType,
} from '../../../packages/tusten/src/entity'
import type { FieldSchema } from '../../../packages/tusten/src/entity'
import { TustenError } from '../../../packages/tusten/src/core/errors'

describe('entity/field: типы и значения', () => {
    it('createField выбирает класс по каноническому типу', () => {
        expect(createField({ n: 'a', t: 'Строка' })).toBeInstanceOf(StringField)
        expect(createField({ n: 'a', t: 'Число целое' })).toBeInstanceOf(IntegerField)
        expect(createField({ n: 'a', t: 'Число дробное' })).toBeInstanceOf(RealField)
        expect(createField({ n: 'a', t: 'Логическое' })).toBeInstanceOf(BooleanField)
        expect(createField({ n: 'a', t: 'Дата' })).toBeInstanceOf(DateField)
        expect(createField({ n: 'a', t: 'UUID' })).toBeInstanceOf(UuidField)
        expect(createField({ n: 'a', t: 'Объект' })).toBeInstanceOf(ObjectField)
        expect(createField({ n: 'a', t: 'Массив' })).toBeInstanceOf(ArrayField)
    })

    it('createField поддерживает alias-ы и сохраняет wire-тип', () => {
        const checks: Array<[string, new (schema: FieldSchema) => Field]> = [
            ['varchar', StringField],
            ['identity', StringField],
            ['link', StringField],
            ['enum', StringField],
            ['int', IntegerField],
            ['float', RealField],
            ['double', RealField],
            ['decimal', RealField],
            ['datetime', DateField],
            ['timestamp', DateField],
            ['record', ObjectField],
            ['model', ObjectField],
            ['recordset', ArrayField],
        ]

        for (const [wireType, Ctor] of checks) {
            const field = createField({ n: 'a', t: wireType })
            expect(field).toBeInstanceOf(Ctor)
            expect(field.toSchema()).toEqual({ n: 'a', t: wireType })
        }
    })

    it('неизвестный wire-тип падает в StringField без потери схемы', () => {
        const field = createField({ n: 'a', t: 'Custom' })
        expect(field).toBeInstanceOf(StringField)
        expect(field.toSchema()).toEqual({ n: 'a', t: 'Custom' })
    })

    it('registerFieldType расширяет TYPE_CONSTRUCTORS', () => {
        registerFieldType('Secret', UuidField)
        const field = createField({ n: 'token', t: 'secret' })
        expect(field).toBeInstanceOf(UuidField)
        expect(field.getType()).toBe(FieldType.uuid)
    })

    it('createField без имени бросает TustenError', () => {
        expect(() => createField({ n: '', t: 'Строка' })).toThrow(TustenError)
    })

    it('StringField: строка, приведение и null', () => {
        const field = createField({ n: 'a', t: 'Строка' })
        expect(field.getType()).toBe(FieldType.string)
        expect(field.getDefaultValue()).toBe('')
        expect(field.serialize(42)).toBe('42')
        expect(field.serialize(null)).toBeNull()
        expect(field.deserialize(42)).toBe('42')
        expect(field.deserialize(undefined)).toBeNull()
    })

    it('IntegerField: целое, строка, null', () => {
        const field = createField({ n: 'a', t: 'Число целое' })
        expect(field.getType()).toBe(FieldType.integer)
        expect(field.getDefaultValue()).toBe(0)
        expect(field.serialize('42.9')).toBe(42)
        expect(field.serialize(42.9)).toBe(42)
        expect(field.serialize('')).toBeNull()
        expect(field.deserialize('7')).toBe(7)
        expect(field.deserialize(null)).toBeNull()
    })

    it('RealField: дробное', () => {
        const field = createField({ n: 'a', t: 'Число дробное' })
        expect(field.getType()).toBe(FieldType.real)
        expect(field.serialize('42.5')).toBe(42.5)
        expect(field.deserialize(42)).toBe(42)
        expect(field.serialize('nope')).toBeNull()
    })

    it('BooleanField: boolean/числа/строки', () => {
        const field = createField({ n: 'a', t: 'Логическое' })
        expect(field.getType()).toBe(FieldType.boolean)
        expect(field.getDefaultValue()).toBe(false)
        expect(field.serialize(true)).toBe(true)
        expect(field.serialize('true')).toBe(true)
        expect(field.serialize('0')).toBe(false)
        expect(field.serialize(0)).toBe(false)
        expect(field.serialize(null)).toBeNull()
        expect(field.deserialize('no')).toBe(false)
    })

    it('DateField: Date ↔ ISO', () => {
        const field = createField({ n: 'a', t: 'Дата' })
        const date = new Date('2026-01-02T03:04:05.000Z')
        expect(field.getType()).toBe(FieldType.date)
        expect(field.getDefaultValue()).toBeNull()
        expect(field.serialize(date)).toBe('2026-01-02T03:04:05.000Z')
        expect(field.serialize(date.getTime())).toBe('2026-01-02T03:04:05.000Z')

        const restored = field.deserialize('2026-01-02T03:04:05.000Z')
        expect(restored).toBeInstanceOf(Date)
        expect((restored as Date).toISOString()).toBe(date.toISOString())
        expect(field.deserialize('not-a-date')).toBeNull()
        expect(field.serialize(null)).toBeNull()
    })

    it('ObjectField и ArrayField', () => {
        const objectField = createField({ n: 'meta', t: 'Объект' })
        const payload = { a: 1 }
        expect(objectField.serialize(payload)).toBe(payload)
        expect(objectField.deserialize(undefined)).toBeNull()

        const arrayField = createField({ n: 'tags', t: 'Массив' })
        expect(arrayField.getDefaultValue()).toEqual([])
        expect(arrayField.serialize('x')).toEqual(['x'])
        expect(arrayField.serialize(['a', 'b'])).toEqual(['a', 'b'])
        expect(arrayField.deserialize(null)).toBeNull()
    })

    it('inferFieldType и createFieldForValue', () => {
        expect(inferFieldType(null)).toBe(FieldType.string)
        expect(inferFieldType(undefined)).toBe(FieldType.string)
        expect(inferFieldType('x')).toBe(FieldType.string)
        expect(inferFieldType(1)).toBe(FieldType.integer)
        expect(inferFieldType(1.5)).toBe(FieldType.real)
        expect(inferFieldType(true)).toBe(FieldType.boolean)
        expect(inferFieldType(new Date())).toBe(FieldType.date)
        expect(inferFieldType([])).toBe(FieldType.array)
        expect(inferFieldType({})).toBe(FieldType.object)
        expect(inferFieldType(1n)).toBe(FieldType.string)

        expect(createFieldForValue('n', 1)).toBeInstanceOf(IntegerField)
        expect(createFieldForValue('s', 'x')).toBeInstanceOf(StringField)
        expect(createFieldForValue('d', new Date())).toBeInstanceOf(DateField)
    })
})

describe('entity/field: readonly', () => {
    it('readonly сохраняется в схеме', () => {
        const field = createField({ n: 'id', t: 'Строка', readonly: true })
        expect(field.isReadonly()).toBe(true)
        expect(field.toSchema()).toEqual({ n: 'id', t: 'Строка', readonly: true })
    })

    it('createFieldForValue принимает readonly', () => {
        const field = createFieldForValue('id', 1, { readonly: true })
        expect(field.isReadonly()).toBe(true)
    })
})
