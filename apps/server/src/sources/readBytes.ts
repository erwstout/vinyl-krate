export class TooLargeError extends Error {}

/** An answer's body. Stops at `max` bytes, whatever size the sender announced. */
export async function readBytes(res: Response, max: number): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body ?? []) {
    size += chunk.length;
    // Leaving the loop ends the download too.
    if (size > max) throw new TooLargeError(`More than ${max} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}
