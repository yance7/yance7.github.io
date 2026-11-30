export function concertRailSize(width: number) {
  const visibleSteps = width <= 500 ? 1.57 : width <= 790 ? 3.65 : 6.3
  const stride = width / visibleSteps
  const posterWidth = stride * .82
  return { stride, posterWidth, buffer: Math.ceil(visibleSteps / 2 + .5) + 1 }
}

export function wrapConcertStep(step: number, length: number) {
  return ((step % length) + length) % length
}

function roundedPosterClip(width: number, height: number, leftInset: number, rightInset: number) {
  const radius = Math.min(12, width * .08)
  const right = width - radius
  const slope = (rightInset - leftInset) * radius / width
  const path = [
    `M ${radius} ${leftInset + slope} L ${right} ${rightInset - slope}`,
    `Q ${width} ${rightInset} ${width} ${rightInset + radius}`,
    `L ${width} ${height - rightInset - radius} Q ${width} ${height - rightInset} ${right} ${height - rightInset + slope}`,
    `L ${radius} ${height - leftInset - slope} Q 0 ${height - leftInset} 0 ${height - leftInset - radius}`,
    `L 0 ${leftInset + radius} Q 0 ${leftInset} ${radius} ${leftInset + slope} Z`
  ].join(' ')
  return `path("${path}")`
}

export function projectConcertPoster(offset: number, width: number, stride: number, posterWidth: number) {
  const radius = width / 2
  const center = offset * stride
  const distance = Math.min(1, Math.abs(center) / radius)
  const projectedWidth = posterWidth * (1 + .18 * distance ** 2)
  const left = center - projectedWidth / 2
  const right = center + projectedWidth / 2
  const height = posterWidth / .75
  const heightAt = (edge: number) => height * (1 + .30 * Math.min(1, Math.abs(edge) / radius) ** 2)
  const leftHeight = heightAt(left)
  const rightHeight = heightAt(right)
  const outerHeight = Math.max(leftHeight, rightHeight)
  const scaleY = outerHeight / height
  const edgeInset = (edgeHeight: number) => (outerHeight - edgeHeight) / (2 * scaleY)
  // Keep image cropping in its 3:4 frame, then shape the silhouette with a 2D projection.
  // A projective CSS matrix flattens the inclined edges in some WebKit renderers.
  return {
    transform: `translate3d(${radius + left}px,${-outerHeight / 2}px,0) scale(${projectedWidth / posterWidth},${scaleY})`,
    clipPath: roundedPosterClip(posterWidth, height, edgeInset(leftHeight), edgeInset(rightHeight)),
    zIndex: 100 - Math.round(distance * 90)
  }
}
