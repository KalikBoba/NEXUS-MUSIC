import { plural } from '../lib/format'

type Props = {
  user: string
  tracksCount: number
  favoritesCount: number
  playlistsCount: number
}

export default function HomeHero({ user, tracksCount, favoritesCount, playlistsCount }: Props) {
  const summary = tracksCount === 0
    ? 'Библиотека пока пустая. Найдите песню через поиск, и она появится здесь.'
    : `В библиотеке ${tracksCount} ${plural(tracksCount, 'трек', 'трека', 'треков')}, ` +
      `${favoritesCount} из них в избранном. ` +
      `Плейлистов: ${playlistsCount}.`

  return (
    <section className="greet">
      <h1>Привет, {user}</h1>
      <p>{summary}</p>
    </section>
  )
}
