import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Music2, Plus, Search, Trash2, Upload, X } from 'lucide-react'
import { audioEngine, type DeckId, type TrackAnalysis } from '../audio/AudioEngine'

interface LibraryModalProps {
  open: boolean
  onLoad: (file: File, deck: DeckId) => Promise<void> | void
  onStartQueue: (files: File[]) => Promise<void> | void
  onTracksAnalyzed?: (tracks: Array<{ name: string; bpm: number | null; key: string | null }>, files?: File[]) => void
  onClose: () => void
}

interface PlaylistTrack {
  id: string
  name: string
  path: string
  file?: File
}

interface Playlist {
  id: string
  name: string
  tracks: PlaylistTrack[]
}

const PLAYLIST_DATABASE = 'nc-djay-playlists'
const PLAYLIST_STORE = 'playlists'
const STARTER_PLAYLIST_ID = 'dj-ncay-starter-set'
const STARTER_PLAYLIST_KEY = 'nc-djay-starter-playlist-v1'
const STARTER_SEEDED_KEY = 'nc-djay-starter-playlist-seeded-v1'
const STARTER_ASSETS = [
  { category: 'Loops', name: 'Acid-303-Loop-128bpm.wav' },
  { category: 'Loops', name: 'Afro-Tribal-Percs-122bpm.wav' },
  { category: 'Loops', name: 'HipHop-BoomBap-92bpm.wav' },
  { category: 'Loops', name: 'House-Groove-124bpm.wav' },
  { category: 'Loops', name: 'Reggaeton-Dembow-96bpm.wav' },
  { category: 'Loops', name: 'Tech-House-Bassline-126bpm.wav' },
  { category: 'Loops', name: 'Techno-909-Peak-130bpm.wav' },
  { category: 'Loops', name: 'Trap-808-Rolls-140bpm.wav' },
  { category: 'One-Shot', name: 'Air-Horn-Classic.wav' },
  { category: 'One-Shot', name: 'Club-Kick-909.wav' },
  { category: 'One-Shot', name: 'Crash-Cymbal.wav' },
  { category: 'One-Shot', name: 'Dub-Siren.wav' },
  { category: 'One-Shot', name: 'HiHat-Open.wav' },
  { category: 'One-Shot', name: 'House-Chord-Minor.wav' },
  { category: 'One-Shot', name: 'Laser-Zap.wav' },
  { category: 'One-Shot', name: 'Riser-Sweep-Up.wav' },
  { category: 'One-Shot', name: 'Snare-Punch.wav' },
  { category: 'One-Shot', name: 'Sub-Drop-808.wav' },
  { category: 'One-Shot', name: 'Vinyl-Backspin.wav' },
  { category: 'One-Shot', name: 'Vinyl-Scratch-Chirp.wav' },
  { category: 'One-Shot', name: 'Vocal-Formant-Ahh.wav' },
  { category: 'One-Shot', name: 'Vocal-Formant-Yeah.wav' },
] as const

function openPlaylistDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(PLAYLIST_DATABASE, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(PLAYLIST_STORE)) {
        request.result.createObjectStore(PLAYLIST_STORE, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Unable to open playlist database'))
  })
}

async function loadPlaylists(): Promise<Playlist[]> {
  const database = await openPlaylistDatabase()
  return new Promise((resolve, reject) => {
    const request = database.transaction(PLAYLIST_STORE, 'readonly').objectStore(PLAYLIST_STORE).getAll()
    request.onsuccess = () => {
      database.close()
      resolve(request.result as Playlist[])
    }
    request.onerror = () => {
      database.close()
      reject(request.error ?? new Error('Unable to read playlists'))
    }
  })
}

async function savePlaylist(playlist: Playlist): Promise<void> {
  const database = await openPlaylistDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(PLAYLIST_STORE, 'readwrite')
    transaction.objectStore(PLAYLIST_STORE).put(playlist)
    transaction.oncomplete = () => {
      database.close()
      resolve()
    }
    transaction.onerror = () => {
      database.close()
      reject(transaction.error ?? new Error('Unable to save playlist'))
    }
    transaction.onabort = () => {
      database.close()
      reject(transaction.error ?? new Error('Playlist save was aborted'))
    }
  })
}

async function removePlaylist(id: string): Promise<void> {
  const database = await openPlaylistDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(PLAYLIST_STORE, 'readwrite')
    transaction.objectStore(PLAYLIST_STORE).delete(id)
    transaction.oncomplete = () => {
      database.close()
      resolve()
    }
    transaction.onerror = () => {
      database.close()
      reject(transaction.error ?? new Error('Unable to delete playlist'))
    }
    transaction.onabort = () => {
      database.close()
      reject(transaction.error ?? new Error('Playlist deletion was aborted'))
    }
  })
}

function formatDuration(seconds: number): string {
  const tenths = Math.round(seconds * 10)
  const minutes = Math.floor(tenths / 600)
  const remaining = (tenths % 600) / 10
  return `${minutes}:${remaining.toFixed(1).padStart(4, '0')}`
}

function getTrackBpm(file: File, analyzedBpm?: number | null): number | null {
  const match = file.name.match(/(?:^|[\s._-])(\d{2,3}(?:\.\d+)?)\s*BPM(?:$|[\s._-])/i)
  if (match) {
    const bpm = Number(match[1])
    return Number.isFinite(bpm) && bpm >= 40 && bpm <= 240 ? bpm : null
  }
  if (STARTER_ASSETS.some((asset) => asset.category === 'One-Shot' && asset.name === file.name)) return null
  return analyzedBpm ?? null
}

function getCamelotKey(file: File, analyzedKey?: string | null): string {
  if (file.name === 'House-Chord-Minor.wav') return '8A'
  if (file.name === 'Acid-303-Loop-128bpm.wav') return '8A'
  const match = file.name.match(/(?:^|[\s._-])(1[0-2]|[1-9])([AB])(?:$|[\s._-])/i)
  if (match) return `${match[1]}${match[2].toUpperCase()}`
  const bundledAsset = STARTER_ASSETS.find((asset) => asset.name === file.name)
  if (bundledAsset?.category === 'One-Shot'
    || file.name === 'Afro-Tribal-Percs-122bpm.wav'
    || file.name === 'Reggaeton-Dembow-96bpm.wav') return '—'
  return analyzedKey ?? '—'
}

async function getWavDuration(file: File): Promise<number | null> {
  if (!file.name.toLowerCase().endsWith('.wav')) return null
  const buffer = await file.arrayBuffer()
  if (buffer.byteLength < 44) return null
  const header = new DataView(buffer)
  const byteRate = header.getUint32(28, true)
  const dataSize = header.getUint32(40, true)
  return byteRate > 0 && dataSize > 0 ? dataSize / byteRate : null
}

function persistStarterPlaylist(playlist: Playlist): void {
  window.localStorage.setItem(STARTER_PLAYLIST_KEY, JSON.stringify({
    id: playlist.id,
    name: playlist.name,
    tracks: playlist.tracks.map(({ id, name, path }) => ({ id, name, path })),
  }))
  window.localStorage.setItem(STARTER_SEEDED_KEY, 'true')
}

function getTrackGenre(file: File): string {
  const name = file.name.toLowerCase()
  const genres: Array<[string, RegExp]> = [
    ['Drum & Bass', /\b(?:dnb|drum.?and.?bass|jungle|amen)\b/],
    ['Hip Hop', /\b(?:hip.?hop|rap|boom.?bap|trap)\b/],
    ['Afro / Latin', /\b(?:afro|latin|reggaeton|moombahton)\b/],
    ['Techno', /\b(?:techno|acid|industrial)\b/],
    ['House', /\b(?:house|deep.?house|tech.?house|disco)\b/],
    ['EDM', /\b(?:edm|festival|big.?room|dubstep)\b/],
    ['Trance', /\b(?:trance|progressive)\b/],
    ['Lo-Fi', /\b(?:lo.?fi|chill|ambient)\b/],
  ]
  return genres.find(([, pattern]) => pattern.test(name))?.[0] ?? 'Altro'
}

function isInBpmRange(bpm: number, range: string): boolean {
  if (range === 'under100') return bpm < 100
  if (range === '100to119') return bpm >= 100 && bpm < 120
  if (range === '120to129') return bpm >= 120 && bpm < 130
  if (range === '130plus') return bpm >= 130
  return true
}

export function LibraryModal({ open, onLoad, onStartQueue, onTracksAnalyzed, onClose }: LibraryModalProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const playlistInput = useRef<HTMLInputElement>(null)
  const analysisQueue = useRef<Promise<void>>(Promise.resolve())
  const [files, setFiles] = useState<File[]>([])
  const [starterLibraryLoading, setStarterLibraryLoading] = useState(true)
  const [durations, setDurations] = useState<Record<string, number>>({})
  const [analyses, setAnalyses] = useState<Record<string, TrackAnalysis>>({})
  const [queue, setQueue] = useState<File[]>([])
  const [search, setSearch] = useState('')
  const [genreFilter, setGenreFilter] = useState('all')
  const [bpmFilter, setBpmFilter] = useState('all')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [playlists, setPlaylists] = useState<Playlist[]>([])
  const [selectedPlaylistId, setSelectedPlaylistId] = useState('')
  const [playlistName, setPlaylistName] = useState('')

  const fileKey = (file: File) => `${file.name}:${file.size}:${file.lastModified}`

  useEffect(() => {
    onTracksAnalyzed?.(files.map((file) => {
      const analysis = analyses[fileKey(file)]
      const camelot = getCamelotKey(file, analysis?.key)
      return {
        name: file.name,
        bpm: getTrackBpm(file, analysis?.bpm),
        key: camelot === '—' ? null : camelot,
      }
    }), files)
  }, [files, analyses, onTracksAnalyzed])

  const registerTrackMetadata = (file: File) => {
    const key = fileKey(file)
    void getWavDuration(file).then((duration) => {
      if (duration !== null) {
        setDurations((current) => ({ ...current, [key]: duration }))
        return
      }
      const audio = new Audio()
      const url = URL.createObjectURL(file)
      audio.preload = 'metadata'
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration)) setDurations((current) => ({ ...current, [key]: audio.duration }))
        URL.revokeObjectURL(url)
      }
      audio.onerror = () => {
        console.warn(`Unable to read duration metadata for ${file.name}`)
        URL.revokeObjectURL(url)
      }
      audio.src = url
    }).catch((metadataError: unknown) => {
      console.warn(`Unable to read WAV duration for ${file.name}`, metadataError)
    })

    analysisQueue.current = analysisQueue.current.then(async () => {
      try {
        const analysis = await audioEngine.analyzeTrack(file)
        setAnalyses((current) => ({ ...current, [key]: analysis }))
      } catch (analysisError) {
        console.warn(`Unable to analyze library track ${file.name}`, analysisError)
      }
    })
  }

  useEffect(() => {
    folderInput.current?.setAttribute('webkitdirectory', '')
  }, [open])

  useEffect(() => {
    let active = true
    void (async () => {
      const starterFiles = await Promise.all(STARTER_ASSETS.map(async (asset) => {
        const path = `./Campioni/${asset.category}/${encodeURIComponent(asset.name)}`
        const response = await fetch(path)
        if (!response.ok) throw new Error(`Unable to load starter sample: ${path}`)
        const blob = await response.blob()
        return {
          file: new File([blob], asset.name, { type: 'audio/wav', lastModified: 0 }),
          path: `Campioni/${asset.category}/${asset.name}`,
        }
      }))
      const savedPlaylists = await loadPlaylists()
      let starterPlaylist = savedPlaylists.find((playlist) => playlist.id === STARTER_PLAYLIST_ID)
      if (!starterPlaylist && window.localStorage.getItem(STARTER_SEEDED_KEY) === null) {
        starterPlaylist = {
          id: STARTER_PLAYLIST_ID,
          name: 'dj.ncay Starter Set',
          tracks: starterFiles.map(({ file, path }) => ({
            id: fileKey(file),
            name: file.name,
            path,
            file,
          })),
        }
        await savePlaylist(starterPlaylist)
        persistStarterPlaylist(starterPlaylist)
      } else if (starterPlaylist) {
        persistStarterPlaylist(starterPlaylist)
      }
      if (!active) return
      const allPlaylists = starterPlaylist
        ? [starterPlaylist, ...savedPlaylists.filter((playlist) => playlist.id !== STARTER_PLAYLIST_ID)]
        : savedPlaylists
      setPlaylists(allPlaylists)
      setSelectedPlaylistId(allPlaylists[0]?.id ?? '')
      setFiles((current) => {
        const byId = new Map(current.map((file) => [fileKey(file), file]))
        for (const { file } of starterFiles) byId.set(fileKey(file), file)
        for (const track of allPlaylists.flatMap((playlist) => playlist.tracks)) {
          if (track.file) byId.set(fileKey(track.file), track.file)
        }
        return [...byId.values()]
      })
      for (const { file } of starterFiles) registerTrackMetadata(file)
      setStarterLibraryLoading(false)
    })().catch((loadError: unknown) => {
      console.error('Unable to restore saved playlists', loadError)
      if (active) {
        setStarterLibraryLoading(false)
        setError('Impossibile caricare la libreria iniziale in questo browser.')
      }
    })
    return () => { active = false }
  }, [])

  const selectedPlaylist = playlists.find((playlist) => playlist.id === selectedPlaylistId) ?? null

  const persistPlaylist = async (playlist: Playlist) => {
    try {
      await savePlaylist(playlist)
      if (playlist.id === STARTER_PLAYLIST_ID) persistStarterPlaylist(playlist)
      setError(null)
    } catch (saveError) {
      console.error(`Unable to save playlist ${playlist.name}`, saveError)
      setError(`Impossibile salvare la playlist "${playlist.name}".`)
      throw saveError
    }
  }

  const createPlaylist = async () => {
    const name = playlistName.trim()
    if (!name) {
      setError('Inserisci un nome per la playlist.')
      return
    }
    const playlist = { id: crypto.randomUUID(), name, tracks: [] }
    try {
      await persistPlaylist(playlist)
      setPlaylists((current) => [...current, playlist])
      setSelectedPlaylistId(playlist.id)
      setPlaylistName('')
    } catch {
      return
    }
  }

  const renamePlaylist = async () => {
    if (!selectedPlaylist) return
    const name = playlistName.trim()
    if (!name) {
      setError('Inserisci il nuovo nome della playlist.')
      return
    }
    const renamed = { ...selectedPlaylist, name }
    try {
      await persistPlaylist(renamed)
      setPlaylists((current) => current.map((playlist) => playlist.id === renamed.id ? renamed : playlist))
      setPlaylistName('')
    } catch {
      return
    }
  }

  const deletePlaylist = async () => {
    if (!selectedPlaylist) return
    try {
      await removePlaylist(selectedPlaylist.id)
      if (selectedPlaylist.id === STARTER_PLAYLIST_ID) {
        window.localStorage.removeItem(STARTER_PLAYLIST_KEY)
        window.localStorage.setItem(STARTER_SEEDED_KEY, 'true')
      }
      setPlaylists((current) => current.filter((playlist) => playlist.id !== selectedPlaylist.id))
      setSelectedPlaylistId(playlists.find((playlist) => playlist.id !== selectedPlaylist.id)?.id ?? '')
      setError(null)
    } catch (deleteError) {
      console.error(`Unable to delete playlist ${selectedPlaylist.name}`, deleteError)
      setError(`Impossibile eliminare la playlist "${selectedPlaylist.name}".`)
    }
  }

  const addToPlaylist = async (file: File) => {
    if (!selectedPlaylist) {
      setError('Crea o seleziona una playlist prima di aggiungere brani.')
      return
    }
    const id = fileKey(file)
    if (selectedPlaylist.tracks.some((track) => track.id === id)) return
    const track: PlaylistTrack = {
      id,
      name: file.name,
      path: file.webkitRelativePath || file.name,
      file,
    }
    const updated = { ...selectedPlaylist, tracks: [...selectedPlaylist.tracks, track] }
    try {
      await persistPlaylist(updated)
      setPlaylists((current) => current.map((playlist) => playlist.id === updated.id ? updated : playlist))
    } catch {
      return
    }
  }

  const removeFromPlaylist = async (trackId: string) => {
    if (!selectedPlaylist) return
    const updated = { ...selectedPlaylist, tracks: selectedPlaylist.tracks.filter((track) => track.id !== trackId) }
    try {
      await persistPlaylist(updated)
      setPlaylists((current) => current.map((playlist) => playlist.id === updated.id ? updated : playlist))
    } catch {
      return
    }
  }

  const exportPlaylist = () => {
    if (!selectedPlaylist) return
    const lines = ['#EXTM3U']
    for (const track of selectedPlaylist.tracks) {
      lines.push(`#EXTINF:-1,${track.name}`, track.path)
    }
    const blob = new Blob([`${lines.join('\r\n')}\r\n`], { type: 'audio/x-mpegurl;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${selectedPlaylist.name.replace(/[<>:"/\\|?*]+/g, '_')}.m3u`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const importPlaylist = async (file?: File) => {
    if (!file) return
    try {
      const lines = (await file.text()).split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
      const imported: PlaylistTrack[] = []
      let nextName: string | null = null
      for (const line of lines) {
        if (line.startsWith('#EXTINF:')) {
          nextName = line.slice(line.indexOf(',') + 1).trim() || null
          continue
        }
        if (line.startsWith('#')) continue
        const basename = line.split(/[\\/]/).pop() || line
        const matchingFile = files.find((item) =>
          (item.webkitRelativePath || item.name).toLowerCase() === line.toLowerCase()
          || item.name.toLowerCase() === basename.toLowerCase())
        imported.push({
          id: matchingFile ? fileKey(matchingFile) : line.toLowerCase(),
          name: matchingFile?.name ?? nextName ?? basename,
          path: line,
          ...(matchingFile ? { file: matchingFile } : {}),
        })
        nextName = null
      }
      const base = selectedPlaylist ?? {
        id: crypto.randomUUID(),
        name: file.name.replace(/\.m3u8?$/i, '') || 'Playlist importata',
        tracks: [],
      }
      const byId = new Map(base.tracks.map((track) => [track.id, track]))
      for (const track of imported) byId.set(track.id, track)
      const updated = { ...base, tracks: [...byId.values()] }
      await persistPlaylist(updated)
      setPlaylists((current) => current.some((playlist) => playlist.id === updated.id)
        ? current.map((playlist) => playlist.id === updated.id ? updated : playlist)
        : [...current, updated])
      setSelectedPlaylistId(updated.id)
      setError(imported.length ? null : 'Il file .m3u non contiene brani.')
    } catch (importError) {
      console.error(`Unable to import playlist ${file.name}`, importError)
      setError('Impossibile leggere o importare il file .m3u.')
    }
  }

  const addFiles = (selected: FileList | null) => {
    if (!selected) return
    const audioFiles = Array.from(selected).filter((file) => file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(file.name))
    setFiles((current) => {
      const byId = new Map(current.map((file) => [fileKey(file), file]))
      for (const file of audioFiles) byId.set(fileKey(file), file)
      return [...byId.values()]
    })
    for (const file of audioFiles) registerTrackMetadata(file)
    setError(audioFiles.length ? null : 'Nessun file audio supportato selezionato.')
  }

  const filtered = useMemo(() => files.filter((file) => {
    const matchesSearch = file.name.toLowerCase().includes(search.trim().toLowerCase())
    const matchesGenre = genreFilter === 'all' || getTrackGenre(file) === genreFilter
    const bpm = getTrackBpm(file, analyses[fileKey(file)]?.bpm)
    const matchesBpm = bpmFilter === 'all' || (bpm !== null && isInBpmRange(bpm, bpmFilter))
    return matchesSearch && matchesGenre && matchesBpm
  }), [files, analyses, search, genreFilter, bpmFilter])

  const loadTrack = async (file: File, deck: DeckId) => {
    setError(null)
    setBusy(true)
    try {
      await onLoad(file, deck)
      onClose()
    } catch (loadError) {
      console.error(`Unable to load ${file.name} into Deck ${deck}`, loadError)
      setError(`Impossibile caricare ${file.name}.`)
    } finally {
      setBusy(false)
    }
  }

  const startQueue = async () => {
    if (!queue.length) return
    setBusy(true)
    setError(null)
    try {
      await onStartQueue(queue)
      onClose()
    } catch (queueError) {
      console.error('Unable to start music queue', queueError)
      setError('Impossibile avviare la coda Automix.')
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null

  return (
    <div className="settings-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="music-dialog" role="dialog" aria-modal="true" aria-labelledby="library-title">
        <header className="music-dialog-header">
          <div><Music2 size={18} /><div><h2 id="library-title">Libreria Musicale</h2><p>{files.length} brani · playlist salvate localmente · analisi audio BPM / Camelot</p></div></div>
          <button type="button" aria-label="Chiudi libreria" onClick={onClose}><X size={19} /></button>
        </header>
        <div className="library-toolbar">
          <label className="library-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cerca brani..." aria-label="Cerca brani" /></label>
          <label className="library-filter">GENERE
            <select value={genreFilter} onChange={(event) => setGenreFilter(event.target.value)} aria-label="Filtra per genere">
              <option value="all">Tutti</option>
              {['House', 'Techno', 'Hip Hop', 'EDM', 'Afro / Latin', 'Drum & Bass', 'Trance', 'Lo-Fi', 'Altro'].map((genre) => <option key={genre} value={genre}>{genre}</option>)}
            </select>
          </label>
          <label className="library-filter">BPM
            <select value={bpmFilter} onChange={(event) => setBpmFilter(event.target.value)} aria-label="Filtra per BPM">
              <option value="all">Tutti</option>
              <option value="under100">&lt; 100</option>
              <option value="100to119">100–119</option>
              <option value="120to129">120–129</option>
              <option value="130plus">130+</option>
            </select>
          </label>
          <button type="button" className="library-add-button" onClick={() => fileInput.current?.click()}><Plus size={15} /> Aggiungi Cartella / Brani</button>
          <button type="button" className="library-folder-button" onClick={() => folderInput.current?.click()}>Cartella</button>
          <input ref={fileInput} className="sr-only" type="file" accept="audio/*,.mp3,.wav,.flac,.ogg,.m4a" multiple onChange={(event) => { addFiles(event.target.files); event.currentTarget.value = '' }} />
          <input ref={folderInput} className="sr-only" type="file" multiple onChange={(event) => { addFiles(event.target.files); event.currentTarget.value = '' }} />
        </div>
        <div className="library-playlist-bar">
          <label>
            PLAYLIST
            <select aria-label="Playlist salvate" value={selectedPlaylistId} onChange={(event) => setSelectedPlaylistId(event.target.value)}>
              <option value="">Seleziona playlist</option>
              {playlists.map((playlist) => <option key={playlist.id} value={playlist.id}>{playlist.name} ({playlist.tracks.length})</option>)}
            </select>
          </label>
          <input value={playlistName} onChange={(event) => setPlaylistName(event.target.value)} placeholder={selectedPlaylist ? 'Nome playlist' : 'Nuova playlist'} aria-label="Nome playlist" />
          <button type="button" onClick={() => void createPlaylist()}><Plus size={13} /> Crea</button>
          <button type="button" disabled={!selectedPlaylist} onClick={() => void renamePlaylist()}>Rinomina</button>
          <button type="button" className="library-playlist-delete" disabled={!selectedPlaylist} onClick={() => void deletePlaylist()} aria-label="Elimina playlist"><Trash2 size={13} /></button>
          <button type="button" disabled={!selectedPlaylist} onClick={exportPlaylist}><Download size={13} /> Esporta .m3u</button>
          <button type="button" onClick={() => playlistInput.current?.click()}><Upload size={13} /> Importa .m3u</button>
          <input ref={playlistInput} className="sr-only" type="file" accept=".m3u,.m3u8,audio/x-mpegurl,audio/mpegurl" onChange={(event) => { void importPlaylist(event.target.files?.[0]); event.currentTarget.value = '' }} />
        </div>
        {selectedPlaylist && <div className="library-playlist-tracks" aria-label={`Brani in ${selectedPlaylist.name}`}>
          <strong>{selectedPlaylist.name} · {selectedPlaylist.tracks.length} brani</strong>
          {selectedPlaylist.tracks.length ? selectedPlaylist.tracks.map((track) => (
            <span key={track.id} title={track.path}>
              {track.name}{track.file ? '' : ' · file non presente nella libreria'}
              <button type="button" aria-label={`Rimuovi ${track.name} dalla playlist`} onClick={() => void removeFromPlaylist(track.id)}><X size={12} /></button>
            </span>
          )) : <span>Nessun brano: aggiungili dall’elenco qui sotto.</span>}
        </div>}
        <div className="library-list">
          {filtered.length ? filtered.map((file, index) => {
            const key = fileKey(file)
            const duration = durations[key]
            const analysis = analyses[key]
            const camelotKey = getCamelotKey(file, analysis?.key)
            const bpm = getTrackBpm(file, analysis?.bpm)
            return (
              <article className="library-track-row" key={key}>
                <div className="library-track-number">{String(index + 1).padStart(2, '0')}</div>
                <div className="library-track-name"><strong>{file.name.replace(/\.[^.]+$/, '')}</strong><span>Audio locale · {(file.size / 1048576).toFixed(1)} MB</span></div>
                <span className="library-track-meta">{bpm === null ? '—' : `${bpm} BPM`}</span>
                <span className="library-track-meta">{camelotKey}</span>
                <span className="library-track-meta">{duration === undefined ? '—' : formatDuration(duration)}</span>
                <div className="library-track-actions">
                  {(['A', 'B', 'C', 'D'] as const).map((deck) => <button key={deck} type="button" disabled={busy} onClick={() => void loadTrack(file, deck)}>Load {deck}</button>)}
                  <button type="button" disabled={!selectedPlaylist} onClick={() => void addToPlaylist(file)}>+ PL</button>
                  <button type="button" aria-label={`Aggiungi ${file.name} alla coda`} onClick={() => setQueue((current) => current.some((item) => item === file) ? current : [...current, file])}>+ Queue</button>
                </div>
              </article>
            )
          }) : <div className="library-empty">{starterLibraryLoading ? 'Caricamento dei campioni inclusi...' : files.length ? 'Nessun brano corrisponde alla ricerca.' : 'Aggiungi file audio o una cartella per iniziare.'}</div>}
        </div>
        <footer className="library-footer">
          <span>{queue.length} in coda</span>
          <div>
            {queue.length > 0 && <button type="button" className="library-queue-start" disabled={busy} onClick={() => void startQueue()}>Avvia Queue Automix</button>}
            <button type="button" className="library-close-button" onClick={onClose}>Chiudi</button>
          </div>
        </footer>
        {error && <p className="music-modal-error" role="alert">{error}</p>}
      </section>
    </div>
  )
}
