(() => {
  const hoursLabel = document.getElementById('kw-hours')
  const minutesLabel = document.getElementById('kw-minutes')
  const temp = document.getElementById('kw-temp')
  const temperature = document.getElementById('kw-temperature')
  const kuwait = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuwait', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  })
  const source = 'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=29.3759&lon=47.9774'
  const key = 'kw-city-temperature-1'
  let next = 0, cached, busy = false
  try { cached = JSON.parse(localStorage.getItem(key)) } catch {}
  function render() {
    const now = Date.now()
    const current = cached?.hours?.find(h => h[0] <= now && now < h[0] + 3600000)
    const label = current ? String(Math.round(current[1])) : '–'
    if (temp.textContent === label) return
    temp.textContent = label
    temp.setAttribute('textLength', label.length === 1 ? '25' : '51')
    temp.setAttribute('x', label.length === 1 ? '910' : '897')
    if (current) temperature.removeAttribute('visibility')
    else temperature.setAttribute('visibility', 'hidden')
  }
  async function refresh() {
    const now = Date.now()
    if (document.hidden) return
    const [hh, mm] = kuwait.format(now).split(':')
    if (minutesLabel.textContent !== mm || hoursLabel.textContent !== hh) {
      hoursLabel.textContent = hh
      minutesLabel.textContent = mm
    }
    render()
    if (busy || now < next || now < cached?.expires) return
    busy = true
    next = now + 900000
    try {
      const res = await fetch(source, {referrerPolicy:'origin', credentials:'omit', signal:AbortSignal.timeout(10000)})
      if (!res.ok) return
      const data = await res.json()
      const hours = data.properties.timeseries.slice(0,6)
        .map(row => [Date.parse(row.time),row.data.instant.details.air_temperature])
        .filter(([t,v]) => Number.isFinite(v) && t > now - 3600000 && t < now + 7200000)
      if (!hours.length) return
      cached = {hours, expires:Math.max(next,Date.parse(res.headers.get('Expires')) || 0)}
      render()
      localStorage.setItem(key, JSON.stringify(cached))
    } catch { /* The time runs independently when offline. */ }
    finally { busy = false }
  }
  refresh()
  setInterval(refresh, 1000)
  document.addEventListener('visibilitychange', refresh)
})()
