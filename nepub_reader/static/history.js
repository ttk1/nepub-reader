// 読書履歴（作品ごとに、最後に読んだ話とその読書位置）の localStorage 管理。
// トップページ（index.js）とリーダー（reader.js）で共有する。

export const HISTORY_KEY = 'nepub_reading_history'
// 履歴に残す作品の数。保存先（localStorage）の容量に収まるようにするための、ゆるい上限
export const MAX_HISTORY = 1000
/** EpubReader の storageKey。表示設定が `<これ>:settings` に保存される（theme.js も読む） */
export const READER_STORAGE_KEY = 'nepub-reader'

/** 作品のキー（site:novel_id）。site がない古い履歴はなろう扱い */
export const novelKey = (item) => `${item.site || 'narou'}:${item.novel_id}`

/** 読書位置（EpubViewer の location）として使える値か。保存されたものやインポートしたものを確かめる */
export const isPosition = (value) => Number.isFinite(value?.index) && Number.isFinite(value?.progress)

/** 保存されている履歴。使えない項目は除く（壊れた項目が 1 つあるだけで、一覧や記録が止まらないように） */
export function getHistory() {
  try {
    const history = JSON.parse(localStorage.getItem(HISTORY_KEY))
    return Array.isArray(history) ? history.map(sanitizeHistoryItem).filter(Boolean) : []
  } catch {
    return []
  }
}

/** 履歴を保存する。保存できたか（容量が足りない、保存が禁止されている、などで失敗する）を返す */
export function saveHistory(history) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)))
    return true
  } catch {
    return false
  }
}

/** 読んだ話を履歴の先頭に記録する（同じ作品の前の記録と置き換える）。保存できたかを返す */
export function recordHistory({ site, novel_id, novel_title, episode_title, last_episode, position }) {
  const entry = { site, novel_id, novel_title, episode_title, last_episode, last_accessed: new Date().toISOString(), position }
  return saveHistory([entry, ...getHistory().filter((item) => novelKey(item) !== novelKey(entry))])
}

/** 履歴の中の、その話の項目（その作品がないか、履歴が別の話を指していれば undefined） */
const findEpisode = (history, site, novelId, episode) =>
  history.find((item) => novelKey(item) === `${site}:${novelId}` && String(item.last_episode) === String(episode))

/** 履歴がその話を指しているか（別のタブで先の話を開いたり、履歴を消したりしていなければ true） */
export const isRecorded = (site, novelId, episode) => findEpisode(getHistory(), site, novelId, episode) !== undefined

/** その話の、保存されている読書位置（履歴がその話を指していなければ undefined） */
export const savedPosition = (site, novelId, episode) => findEpisode(getHistory(), site, novelId, episode)?.position

/**
 * 読んでいる話の読書位置を保存する（履歴がその話を指しているときだけ。別のタブで先の話を開いていたら触らない）。
 * 読んだ時刻も新しくして、先頭へ移す: 時刻が話を開いたときのままだと、ほかの端末の履歴を取り込んだときに、
 * 読み進めた方の位置が、後から開いただけの古い位置に負ける（mergeHistory）。
 * 保存に失敗したときだけ false を返す
 */
export function savePosition(site, novelId, episode, position) {
  const history = getHistory()
  const item = findEpisode(history, site, novelId, episode)
  if (!item) return true
  // 画面の大きさが変わったときなど、位置が変わっていなければ、読んだことにしない
  if (item.position?.index === position.index && item.position.progress === position.progress) return true
  Object.assign(item, { position, last_accessed: new Date().toISOString() })
  return saveHistory([item, ...history.filter((other) => other !== item)])
}

// 作品 ID と話の形（サイトごと）。リンク先や `/read/...` に入れるものなので、形の違うものは使わない。
// サーバーが受け付ける形（episodes.py の is_valid_episode）に合わせる
const ID_PATTERNS = {
  narou: { novel: /^[0-9a-z]{1,20}$/i, episode: /^[1-9]\d{0,4}$/ },
  kakuyomu: { novel: /^\d{1,30}$/, episode: /^\d{1,30}$/ },
}

/** 履歴の 1 件（保存されていたもの、インポートしたもの）を検証し、既知の項目だけを残す（使えないものは null） */
export function sanitizeHistoryItem(item) {
  if (!item || typeof item !== 'object') return null
  const site = item.site === 'kakuyomu' ? 'kakuyomu' : 'narou'
  const matches = (value, pattern) => (typeof value === 'string' || typeof value === 'number') && pattern.test(String(value))
  if (!matches(item.novel_id, ID_PATTERNS[site].novel) || !matches(item.last_episode, ID_PATTERNS[site].episode)) return null
  const text = (value, fallback) => (typeof value === 'string' ? value : fallback)
  return {
    site,
    novel_id: String(item.novel_id),
    novel_title: text(item.novel_title, String(item.novel_id)),
    episode_title: text(item.episode_title, ''),
    last_episode: item.last_episode,
    last_accessed: text(item.last_accessed, ''),
    position: isPosition(item.position) ? { index: item.position.index, progress: item.position.progress } : undefined,
  }
}

/** 2 つの履歴を合わせる。同じ作品は last_accessed が新しい方を残し、新しい順に並べる（ISO 8601 の文字列は辞書順で時刻順になる） */
export function mergeHistory(current, imported) {
  const newer = (a, b) => (a.last_accessed || '') > (b.last_accessed || '')
  const latest = new Map()
  for (const item of [...current, ...imported]) {
    const key = novelKey(item)
    if (!latest.has(key) || newer(item, latest.get(key))) latest.set(key, item)
  }
  return [...latest.values()].sort((a, b) => (newer(a, b) ? -1 : newer(b, a) ? 1 : 0))
}

/** 作品名か話タイトルに、語（空白で区切ったもの）をすべて含む履歴。全角と半角、大文字と小文字は区別しない */
export function searchHistory(history, query) {
  const normalize = (text) => text.normalize('NFKC').toLowerCase()
  const words = normalize(query).split(/\s+/).filter(Boolean)
  return history.filter((item) => {
    const text = normalize(`${item.novel_title} ${item.episode_title}`)
    return words.every((word) => text.includes(word))
  })
}

// 以前の版は、読書位置を EpubReader に保存させていた（`nepub-reader:position:<site>:<作品 ID>:<話>`）。
// 履歴が指している話のものを履歴に移し、残りは消す
function migratePositions() {
  const prefix = `${READER_STORAGE_KEY}:position:`
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((key) => key.startsWith(prefix))
    if (keys.length === 0) return
    const history = getHistory()
    for (const key of keys) {
      const item = history.find((item) => `${novelKey(item)}:${item.last_episode}` === key.slice(prefix.length))
      try {
        const position = JSON.parse(localStorage.getItem(key))
        if (item && !item.position && isPosition(position)) item.position = position
      } catch {}
    }
    // 移した先に保存できてから消す（保存できなければ、次に開いたときにやり直す）
    if (saveHistory(history)) for (const key of keys) localStorage.removeItem(key)
  } catch {}
}
migratePositions()
