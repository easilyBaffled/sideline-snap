// The magazine cover is portrait; photos are wide. Cut a full-height slice of the cover's shape around the subject,
// kept inside the photo. cx is the subject's x in the photo, -1 (left edge) to 1 (right edge).
export function coverCrop(cx, srcW, srcH, aspect = 0.8) {
  const sw = Math.round(srcH * aspect), mid = ((Math.max(-1, Math.min(1, cx || 0)) + 1) / 2) * srcW;
  return { sx: Math.round(Math.max(0, Math.min(srcW - sw, mid - sw / 2))), sy: 0, sw, sh: srcH };
}
