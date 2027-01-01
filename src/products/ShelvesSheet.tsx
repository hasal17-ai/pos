import { useState } from 'react'
import type { Catalogue } from '../lib/catalogue'
import { db, type CategoryRow } from '../lib/db'
import { useLang } from '../lib/i18n'
import { newCategory } from '../lib/products'
import { Icon } from '../ui/art'
import { TextField } from '../ui/Fields'
import { Sheet } from '../ui/Sheet'
import { shelfName } from './ProductsScreen'

/** Names and order of the shelves. */
export function ShelvesSheet({ cat, reload, onClose }: { cat: Catalogue; reload: () => Promise<void>; onClose: () => void }) {
  const { t, lang } = useLang()
  const [edit, setEdit] = useState<CategoryRow | null>(null)
  const [tried, setTried] = useState(false)
  const [failed, setFailed] = useState(false)
  const list = cat.categories
  const put = async (rows: CategoryRow[]) => {
    setFailed(false)
    try {
      const updated_at = new Date().toISOString()
      await db.categories.bulkPut(rows.map(r => ({ ...r, updated_at })))
      await reload()
      setEdit(null)
      setTried(false)
    } catch (e) { console.error(e); setFailed(true) }
  }
  const up = (i: number) => {
    const order = [...list]
    order.splice(i - 1, 0, ...order.splice(i, 1))
    void put(order.map((c, sort) => ({ ...c, sort })))
  }
  const bad = failed && <p className="note-bad mb-2" role="alert">{t('notSaved')}</p>

  if (edit) {
    const held = cat.active.filter(p => p.row.category_id === edit.id).length, known = list.some(c => c.id === edit.id)
    return (
      <Sheet key="edit" title={known ? shelfName(edit, lang) : t('newShelf').replace('…', '')} onClose={() => setEdit(null)}>
        <TextField id="c-name" label={t('shelfName')} value={edit.name} max={80} bad={tried && !edit.name.trim() ? t('needName') : undefined} onChange={name => setEdit({ ...edit, name })} />
        <TextField id="c-si" lang="si" label={t('nameSi')} value={edit.name_si ?? ''} max={80} onChange={name_si => setEdit({ ...edit, name_si })} />
        <TextField id="c-ta" lang="ta" label={t('nameTa')} value={edit.name_ta ?? ''} max={80} onChange={name_ta => setEdit({ ...edit, name_ta })} />
        {bad}
        <button className="btn btn-main w-full mt-2" onClick={() => { setTried(true); if (edit.name.trim()) void put([{ ...edit, name: edit.name.trim(), name_si: edit.name_si?.trim() || null, name_ta: edit.name_ta?.trim() || null }]) }}>{t('save')}</button>
        {known && (held ? <p className="text-small text-ink-soft mt-4">{t('shelfFull', { n: held })}</p>
          : <button className="btn w-full mt-3 text-danger" onClick={() => void put([{ ...edit, archived_at: new Date().toISOString() }])}>{t('removeShelf')}</button>)}
      </Sheet>
    )
  }
  return (
    <Sheet key="list" title={t('shelves')} onClose={onClose}>
      <p className="text-ink-soft mb-2">{t('shelvesHint')}</p>
      {bad}
      <ul>{list.map((c, i) => {
        const name = shelfName(c, lang)
        return (
          <li key={c.id} className="flex items-center gap-2 border-t border-line py-1.5">
            <span className="flex-1 min-w-0 font-semibold break-words">{name}</span>
            {i > 0 && <button className="btn px-3" aria-label={t('moveUp', { name })} title={t('moveUp', { name })} onClick={() => up(i)}><Icon name="up" /></button>}
            <button className="btn px-3" aria-label={t('renameShelf', { name })} title={t('renameShelf', { name })} onClick={() => setEdit(c)}><Icon name="pen" /></button>
          </li>
        )
      })}</ul>
      <button className="btn w-full mt-3" onClick={() => setEdit(newCategory('', Math.max(0, ...list.map(c => c.sort)) + 1))}><Icon name="plus" />{t('newShelf').replace('…', '')}</button>
    </Sheet>
  )
}
