import { useEffect, useState } from 'react'

type Props = {
  src?: string
  alt?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
}

export default function Cover({ src, alt, size = 'md' }: Props) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (!src || failed) {
    return <div className={`cover cover-${size} cover-empty`}>♪</div>
  }

  return (
    <div className={`cover cover-${size}`}>
      <img
        src={src}
        alt={alt || ''}
        loading="lazy"
        draggable={false}
        onError={() => setFailed(true)}
      />
    </div>
  )
}
