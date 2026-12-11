/** Memicu unduhan Blob di browser lewat anchor sementara. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Cabut URL setelah unduhan sempat dimulai.
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
