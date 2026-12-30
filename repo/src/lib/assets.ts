/**
 * Picture URLs carry a version tag. A phone that kept an old bad copy in its
 * cache asks for a new address, so a fixed picture always replaces it.
 * Change ASSET_VERSION when a picture file is replaced.
 */
const ASSET_VERSION = '2';

export function asset(path: string): string {
  const join = path.includes('?') ? '&' : '?';
  return `${path}${join}v=${ASSET_VERSION}`;
}
