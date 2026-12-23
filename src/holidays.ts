export const holidays = {
  christmas: 'Christmas',
  easter: 'Easter',
  valentines: 'Valentine’s Day',
  mothers: 'Mother’s Day',
  fourth: '4th of July',
  thanksgiving: 'Thanksgiving',
}

// Gregorian Easter, using the Meeus/Jones/Butcher algorithm.
function easterSunday(year: number) {
  const floor = Math.floor
  const a = year % 19
  const b = floor(year / 100)
  const c = year % 100
  const f = floor((b + 8) / 25)
  const g = floor((b - f + 1) / 3)
  const h = (19 * a + b - floor(b / 4) - g + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * floor(c / 4) - h - c % 4) % 7
  const m = floor((a + 11 * h + 22 * l) / 451)
  const value = h + l - 7 * m + 114
  return Date.UTC(year, floor(value / 31) - 1, value % 31 + 1)
}

export function seasonalTheme(date: Date): keyof typeof holidays | undefined {
  const year = date.getFullYear()
  const month = date.getMonth()
  if (month === 11) return 'christmas'
  if (month === 10) return 'thanksgiving'
  // Compare local calendar dates on an even day scale, independent of DST.
  const today = Date.UTC(year, month, date.getDate())
  const mothersDay = 8 + (7 - new Date(Date.UTC(year, 4, 1)).getUTCDay()) % 7
  const dates = {
    valentines: Date.UTC(year, 1, 14), easter: easterSunday(year),
    mothers: Date.UTC(year, 4, mothersDay), fourth: Date.UTC(year, 6, 4),
  }
  for (const key of Object.keys(dates) as (keyof typeof dates)[]) {
    const diff = dates[key] - today
    if (diff >= 0 && diff <= 7 * 86400000) return key
  }
}
