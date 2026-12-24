import { useState } from 'react'
import { api, message } from './api'
import type { BackupIndex, RecipeBackup } from './backup-data'
import { localDate } from './household'
import { PHOTO_BYTES } from './recipe'
import { ErrorText } from './ui'

const MAX_ARCHIVE = 150_000_000
const coverPath = (id: string, n: number) => `covers/${id}/${n}.jpg`
const photoPath = (id: string, page: number) => `photos/${id}/${page}.jpg`
const recipePath = (id: string) => `recipes/${id}.json`
const cookingPath = (id: string) => `cooking/${id}.jpg`
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/

async function image(path: string) {
  const response = await fetch('/api' + path, { cache: 'no-store' })
  if (!response.ok) throw new Error('A photo could not be downloaded. Try the backup again.')
  return new Uint8Array(await response.arrayBuffer())
}

function dataUrl(bytes: Uint8Array) {
  let base64 = ''
  for (let offset = 0; offset < bytes.length; offset += 24_576) {
    base64 += btoa(String.fromCharCode(...bytes.subarray(offset, offset + 24_576)))
  }
  return 'data:image/jpeg;base64,' + base64
}

export function BackupPanel() {
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState<File>()

  async function download() {
    setBusy(true)
    setError('')
    setStatus('Preparing your backup…')
    try {
      const { zip, strToU8 } = await import('fflate')
      const index = await api<BackupIndex>('/backup')
      const files: Record<string, Uint8Array> = { 'recipe-box.json': strToU8(JSON.stringify({ format: 1, ...index })) }
      let size = files['recipe-box.json'].length
      function add(path: string, value: Uint8Array) {
        size += value.length
        if (size > MAX_ARCHIVE) throw new Error('This cookbook exceeds the 150 MB browser backup limit.')
        files[path] = value
      }
      for (const [position, id] of index.recipeIds.entries()) {
        setStatus(`Backing up recipe ${position + 1} of ${index.recipeIds.length}…`)
        const record = await api<RecipeBackup>(`/backup/recipes/${id}`)
        for (let i=1; i<=(record.coverCount ?? 0); i++) add(coverPath(id,i),await image(`/recipes/${id}/covers/${i}`))
        add(recipePath(id), strToU8(JSON.stringify(record)))
        for (let page = 1; page <= record.photoCount; page++) add(photoPath(id, page), await image(`/recipes/${id}/photos/${page}`))
      }
      for (const row of index.history) {
        if (row.hasPhoto) add(cookingPath(row.id), await image(`/cooking-log/${row.id}/photo`))
      }
      const archive = await new Promise<Uint8Array>((resolve, reject) => zip(files, { level: 0 }, (error, bytes) => error ? reject(error) : resolve(bytes)))
      const url = URL.createObjectURL(new Blob([Uint8Array.from(archive)], { type: 'application/zip' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `recipe-box-backup-${localDate()}.zip`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
      setStatus(`Backup downloaded · ${index.recipeIds.length} recipes.`)
    } catch (error) { setError(message(error)); setStatus('') }
    finally { setBusy(false) }
  }

  async function restore() {
    if (!file || busy) return
    setBusy(true)
    setError('')
    setStatus('Checking the backup…')
    try {
      if (file.size > MAX_ARCHIVE + 2_000_000) throw new Error('Choose a cookbook backup under 150 MB.')
      const { unzip, strFromU8 } = await import('fflate')
      let total = 0
      let invalid = false
      const input = new Uint8Array(await file.arrayBuffer())
      const files = await new Promise<Record<string, Uint8Array>>((resolve, reject) => unzip(input, { filter: entry => {
        const isPhoto = /^(?:(?:photos|covers)\/[0-9a-f-]{36}\/[1-4]|cooking\/[0-9a-f-]{36})\.jpg$/.test(entry.name)
        const isMetadata = entry.name === 'recipe-box.json' || /^recipes\/[0-9a-f-]{36}\.json$/.test(entry.name)
        const keep = (isPhoto ? entry.originalSize <= PHOTO_BYTES : isMetadata && entry.originalSize <= 16_000_000)
          && entry.originalSize + total <= MAX_ARCHIVE
        if (keep) total += entry.originalSize
        else invalid = true
        return keep
      } }, (error, entries) => error ? reject(error) : resolve(entries)))
      if (invalid || !files['recipe-box.json']) throw new Error('Choose a valid cookbook backup.')
      const index = JSON.parse(strFromU8(files['recipe-box.json'])) as BackupIndex & { format: number }
      if (index.format !== 1 || !Array.isArray(index.recipeIds) || !Array.isArray(index.collections) ||
          !Array.isArray(index.queue) || !Array.isArray(index.history)) throw new Error('This backup format is not supported.')
      const records = index.recipeIds.map(id => {
        if (!uuid.test(id) || !Object.hasOwn(files, recipePath(id))) throw new Error('The backup is missing a recipe.')
        const record = JSON.parse(strFromU8(files[recipePath(id)])) as RecipeBackup
        if (record.id !== id || !Number.isInteger(record.photoCount) || record.photoCount < 0 || record.photoCount > 4) {
          throw new Error('The backup contains a malformed recipe.')
        }
        for (let page = 1; page <= record.photoCount; page++) {
          if (!files[photoPath(id, page)]) throw new Error('The backup is missing a source card.')
        }
        if (record.coverCount !== undefined && (!Number.isInteger(record.coverCount) || record.coverCount < 0 || record.coverCount > 4)) throw new Error('Invalid dish photo count.')
        for (let i=1; i<=(record.coverCount ?? 0); i++) if (!files[coverPath(id,i)]) throw new Error('Missing dish photo.')
        return record
      })
      if (index.history.some(row => row.hasPhoto && (!uuid.test(row.id) || !files[cookingPath(row.id)]))) {
        throw new Error('The backup is missing a cooking photo.')
      }
      let added = 0
      for (const [position, record] of records.entries()) {
        setStatus(`Restoring recipe ${position + 1} of ${records.length}…`)
        const covers = Array.from({length: record.coverCount ?? 0}, (_,i) => dataUrl(files[coverPath(record.id,i+1)]))
        const photos = Array.from({ length: record.photoCount }, (_, i) => dataUrl(files[photoPath(record.id, i + 1)]))
        const result = await api<{ restored: boolean }>(`/backup/recipes/${record.id}`, 'POST', { record, photos, covers })
        if (result.restored) added++
      }
      for (const [kind, items] of [['collection', index.collections], ['queue', index.queue], ['cooked', index.history]] as const) {
        setStatus(`Restoring ${kind === 'cooked' ? 'cooking history' : kind === 'queue' ? 'meal queue' : 'collections'}…`)
        for (const item of items) {
          await api('/backup/restore', 'POST', { kind, item })
          if ('hasPhoto' in item && item.hasPhoto) {
            await api(`/backup/cooking-photo/${item.id}`, 'POST', { photo: dataUrl(files[cookingPath(item.id)]) })
          }
        }
      }
      setStatus(`Restored ${added} recipes. Skipped ${records.length - added} recipes already in this cookbook.`)
    } catch (error) {
      setError(message(error) + ' You can retry the same backup without creating duplicates.')
      setStatus('')
    } finally { setBusy(false) }
  }

  return <section className="panel planning" aria-label="Cookbook backup">
    <h2>Backup &amp; restore</h2>
    <p>Back up recipe versions, private notes, photos, collections, the meal queue, and cooking history. Keep your ZIP private.</p>
    <div className="actions"><button type="button" disabled={busy} onClick={download}>Download cookbook backup</button></div>
    <label>Abby’s Recipes backup ZIP<input type="file" accept=".zip,application/zip" disabled={busy}
      onChange={event => setFile(event.target.files?.[0])} /></label>
    <div className="actions"><button className="secondary" type="button" disabled={busy || !file} onClick={restore}>Restore missing recipes</button></div>
    <p>Existing recipes and collections are kept. Share links and shopping lists are excluded.</p>
    {status && <p role="status">{status}</p>}
    <ErrorText>{error}</ErrorText>
  </section>
}
