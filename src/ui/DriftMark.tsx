// Drift's logo (Dec 16, 2026): an iceberg, a small tip on top and everything else underneath. The owner picked it from six.
// The drawing is public/mark.svg; the app icons in src-tauri/icons and public/favicon.png are made from it (npx tauri icon).
export function DriftMark({ size = 22 }: { size?: number }) {
  return <img className="mark" src="/mark.svg" width={size} height={size} alt="" draggable={false} />;
}
