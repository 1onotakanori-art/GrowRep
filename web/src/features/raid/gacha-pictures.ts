// gacha/ に置いた絵。無い名前は undefined で、呼ぶ側が仮の絵を出す
const files = import.meta.glob<string>('./gacha/*.{png,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
});
export const gachaPictures: Record<string, string | undefined> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url]),
);
