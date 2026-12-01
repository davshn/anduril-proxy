/** What Anduril is doing; each pose shows as a glow around her. */
export type Pose = 'base' | 'trabajando' | 'necesita' | 'error' | 'terminado'

/**
 * Anduril has one drawing for every pose and both themes: the head from anduril-bot's concept art.
 * The animated loop (a bob and a blink) when motion is welcome, else the still.
 */
export function petArtName(animated: boolean): string {
  return animated ? 'anduril.webp' : 'anduril.png'
}
