import { describe, expect, it } from 'vitest'
import { areaKm2, dentro, distanciaKm, estacionado, exposicion, resumen, variacion24 } from './sim'
// @ts-expect-error módulo JS sin tipos
import { parsePrefectura } from '../scripts/pna.mjs'

describe('exposición por franja', () => {
  it('a 10,05 m: la franja baja queda debajo, la siguiente parcialmente', () => {
    expect([1, 2, 3, 4, 5].map((c) => exposicion(c, 10.05))).toEqual(['bajo', 'parcial', 'sobre', 'sobre', 'sobre'])
  })
  it('respeta los límites exactos', () => {
    expect(exposicion(2, 10.73)).toBe('bajo')
    expect(exposicion(3, 10.73)).toBe('sobre')
  })
  it('resume porcentajes', () => {
    expect(resumen([40, 30, 20, 10, 0], 10.05)).toEqual({ bajo: 40, parcial: 30 })
  })
})

describe('geometría', () => {
  const sq = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]
  const hueco = [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6], [0.4, 0.4]]
  it('punto en polígono con hueco', () => {
    expect(dentro([0.2, 0.2], [[sq, hueco]])).toBe(true)
    expect(dentro([0.5, 0.5], [[sq, hueco]])).toBe(false)
  })
  it('área y distancia en el ecuador', () => {
    expect(areaKm2([[sq]])).toBeCloseTo(12340, -2)
    expect(distanciaKm([0, 0], [1, 0])).toBeCloseTo(111.2, 0)
  })
})

describe('Prefectura', () => {
  const html = `<table><tr class="x"><th data-label="Puerto:">FORMOSA</th><td data-label="Ultimo Registro:" class="w">10.05</td>
    <td data-label="Fecha Hora:"><b>26/DEC/26 - 1200</b></td><td data-label="Estado:">EVACUACION CRECE</td></tr></table>`
  it('lee altura, fecha argentina y estado', () => {
    expect(parsePrefectura(html, 'FORMOSA')).toEqual({ altura: 10.05, fecha: '2026-12-26T12:00:00-03:00', estado: 'EVACUACION CRECE' })
  })
  it('devuelve null si cambia el formato', () => {
    expect(parsePrefectura('<html></html>', 'FORMOSA')).toBeNull()
  })
})

it('variación en 24 h: usa la lectura más cercana y dice las horas reales', () => {
  const h: [string, number][] = [['2026-12-26T12:00:00-03:00', 10.05], ['2026-12-26T18:00:00-03:00', 10.14]]
  const r = variacion24(h, { t: '2026-12-27T09:00:00-03:00', v: 10.2 })
  expect(r?.cm).toBe(15)
  expect(r?.horas).toBe(21)
  expect(variacion24(h, { t: '2026-12-29T09:00:00-03:00', v: 10.2 })).toBeNull()
})

it('estacionado: sin cambios durante al menos 6 h', () => {
  const h: [string, number][] = [['2026-12-30T15:00:00-03:00', 10.66], ['2026-12-30T21:00:00-03:00', 10.79], ['2026-12-31T06:00:00-03:00', 10.79]]
  const ultimo = { t: '2026-12-31T15:00:00-03:00', v: 10.79 }
  expect(estacionado(h, ultimo)).toBe(true)
  expect(estacionado(h, { ...ultimo, v: 10.8 })).toBe(false)
  // Solo 3 h sin cambios
  expect(estacionado(h, { t: '2026-12-31T00:00:00-03:00', v: 10.79 })).toBe(false)
  // Sin lecturas suficientemente recientes no se puede afirmar
  expect(estacionado(h.slice(0, 2), ultimo)).toBe(false)
  expect(estacionado([], ultimo)).toBe(false)
})
