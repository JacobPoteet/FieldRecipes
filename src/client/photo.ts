// A picture ready to go into an entry. JPEG and PNG go as they are. Anything
// else this window can open is drawn again as a JPEG, since Day One's apps all
// read that.

const MOST_PX = 4096;

export async function photoFrom(file: Blob): Promise<Blob> {
  if (file.type === "image/jpeg" || file.type === "image/png") return file;
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error("This picture cannot be opened here. Save it as a JPEG first.");
  });
  const scale = Math.min(1, MOST_PX / Math.max(picture.width, picture.height));
  const canvas = new OffscreenCanvas(Math.round(picture.width * scale), Math.round(picture.height * scale));
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
}

export const pictureIn = (data: DataTransfer | null): File | null => [...(data?.files ?? [])].find(({ type }) => type.startsWith("image/")) ?? null;
