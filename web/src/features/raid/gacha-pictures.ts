// gacha/ に置いた、ガチャの演出と景品の絵
const files = import.meta.glob<string>('./gacha/*.{png,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
});
export const gachaPictures: Record<string, string | undefined> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.\w+$/g, ''), url]),
);

/** 絵の名前が id と違う景品（massage は「ストレッチ」の id） */
const PICTURE_NAME: Record<string, string> = { massage: 'stretch' };
/** 景品の絵。id は RAID_ITEMS の id か、title / title_gold */
export const prizePicture = (id: string): string | undefined =>
  gachaPictures[`gacha_item_${PICTURE_NAME[id] || id}`];
