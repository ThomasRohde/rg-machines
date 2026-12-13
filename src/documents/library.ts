import type { Machine, Take } from '../model'
import { checkedTake, machineFrom } from './format'

const draftKey = 'rg.workshop.draft.1'

export function restoreDraft() {
  const raw = localStorage.getItem(draftKey)
  if (!raw) return null
  const parsed = JSON.parse(raw)
  // The initial format contained just the design. Protect it as unsaved.
  return {doc:machineFrom(parsed),dirty:parsed.unsaved!==false,project:parsed.trayKey as string|undefined}
}
export function writeDraft(machine: Machine, unsaved:boolean, trayKey?:string, protectExisting=false) {
  if (protectExisting) {
    // Defer all writes until a real edit. If even a backup will not fit,
    // fail the new autosave and leave the original text at its existing key.
    const raw=localStorage.getItem(draftKey)
    if (raw!==null) {
      const key=draftKey+'.recovery'
      const previous=localStorage.getItem(key)
      if (previous!==null && previous!==raw) throw Error('A previous draft needs recovery.')
      localStorage.setItem(key,raw)
    }
  }
  localStorage.setItem(draftKey, JSON.stringify({...machine,unsaved,trayKey}))
}

export type Entry = { id: string; type: 'design' | 'take'; name: string; saved: number; space: Machine['space'] }

let database: Promise<IDBDatabase> | undefined
function openLibrary() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rg-library', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('index', { keyPath: 'id' })
      request.result.createObjectStore('data')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
export async function listEntries(): Promise<Entry[]> {
  const db = await openLibrary()
  const rows: Entry[] = await result(db.transaction('index').objectStore('index').getAll())
  return rows.sort((a,b) => b.saved - a.saved)
}
export async function saveEntry(name: string, value: Machine | Take) {
  const db = await openLibrary()
  const isTake = 'samples' in value
  const entry: Entry = { id: crypto.randomUUID(), type: isTake ? 'take' : 'design', name, saved: Date.now(),
    space: isTake ? value.machine.space : value.space }
  const tx = db.transaction(['index','data'], 'readwrite')
  tx.objectStore('index').put(entry)
  tx.objectStore('data').put(value, entry.id)
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
  return entry
}
export async function readEntry(entry: Entry): Promise<Machine | Take> {
  const db = await openLibrary()
  const value = await result(db.transaction('data').objectStore('data').get(entry.id))
  if (!value) throw new Error('This item is missing from the library.')
  return entry.type === 'take' ? checkedTake(value, value.samples) : machineFrom(value)
}
export async function removeEntry(id: string) {
  const db = await openLibrary()
  const tx = db.transaction(['index', 'data'], 'readwrite')
  tx.objectStore('index').delete(id)
  tx.objectStore('data').delete(id)
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
