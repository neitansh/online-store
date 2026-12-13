const DECIMAL_PATTERN = /^-?\d+(?:\.\d+)?$/

const MINUS = '\u2212'
const NBSP = '\u00a0'

function groupIntegerPart(value: string): string {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)
}

/**
 * Деньги приходят строкой (Decimal(12,2)). Перевод в number потерял бы точность
 * и округлил бы суммы на больших заказах, поэтому форматируем строку по частям.
 */
export function formatMoney(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '—'
  }

  const source = typeof value === 'number' ? String(value) : value.trim()
  if (source.length === 0 || !DECIMAL_PATTERN.test(source)) {
    return '—'
  }

  const isNegative = source.startsWith('-')
  const unsigned = isNegative ? source.slice(1) : source
  const [rawInteger = '0', rawFraction = ''] = unsigned.split('.')
  const integer = rawInteger.replace(/^0+(?=\d)/, '')
  const fraction = `${rawFraction}00`.slice(0, 2)

  return `${isNegative ? MINUS : ''}${groupIntegerPart(integer)},${fraction}${NBSP}₽`
}

export function formatQuantity(value: number | string): string {
  const numeric = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numeric) ? String(Math.round(numeric)) : '0'
}

/** Цена из админ-формы: строка с двумя знаками после точки, без валюты. */
export function isValidMoneyInput(value: string): boolean {
  return /^\d{1,10}(\.\d{1,2})?$/.test(value.trim())
}

/** Приводим ввод к каноническому Decimal-виду без арифметики над float. */
export function normalizeMoneyInput(value: string): string {
  const [integer = '0', fraction = ''] = value.trim().split('.')

  return `${integer}.${`${fraction}00`.slice(0, 2)}`
}
